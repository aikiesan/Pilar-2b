#!/usr/bin/env python3
"""Fill monitor_unit_geometry (migration 045): the Brazil map's outlines.

The full-resolution IBGE mesh (municipalities.geometry, 5,571 outlines) is
simplified once with mapshaper, which keeps the borders neighbours share as
single arcs. The municipalities are then snapped to the grid of the decimals
the API serves and repaired, and the intermediate regions (rgint) and states
(uf) are dissolved from those snapped municipalities. Neighbours meet on one
line at every level, a state is exactly the union of its municipalities, and
what the API serves is what this script validated.

Before this, the API simplified each municipality on its own at request time
(ST_SimplifyPreserveTopology), which opened gaps and cut corners between
neighbours, and dissolved rgint and uf with ST_Union on every cold request.

    DATABASE_URL=postgresql://... python scripts/build_monitor_geometry.py --interval 700
    ... --dry-run --dump /tmp/geom   # build, check, write the simplified GeoJSON, save nothing

Needs Node (npx downloads the pinned mapshaper the first time). The work folder
comes from Python's tempfile, so TMPDIR moves it (the 440 MB export needs room).
Writes the three levels in one transaction and commits only if every outline is
valid as served, none is empty and no code was lost or added. Safe to re-run:
it replaces the table's rows. After it, restart the backend so the GeoJSON cache
is rebuilt.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

MAPSHAPER = "mapshaper@0.6.102"
# Measured 2026-12-10 (300 m to 1 km): 700 m keeps the corners round at
# national and state zoom for about 1.4 MB gzipped at 3 decimals; 400 m was
# 2.3 MB, over the 2 MB budget. Lucas picked 700 m.
DEFAULT_INTERVAL_M = 700
# The decimals the API serves (monitor_service.BUILT_DECIMALS) and their grid.
# Outlines are snapped to that grid here and validated there, so rounding on
# output changes nothing. Without the snap, 3-decimal output collapsed rings or
# made them touch (9 invalid at 700 m).
SERVED_DECIMALS = 3
GRID_DEGREES = 10**-SERVED_DECIMALS
# Snap, repair, snap again: a repair can add vertices off the grid.
SNAP_ROUNDS = 3
LEVELS = ("municipality", "rgint", "uf")

# One outline: on the grid, repaired, polygons only.
SNAP_SQL = "ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SnapToGrid(geom, %s)), 3))"
# True when an outline would not survive being served at SERVED_DECIMALS.
SERVED_INVALID_SQL = (
    "ST_IsEmpty(geom) OR NOT ST_IsValid(geom) "
    "OR NOT ST_IsValid(ST_GeomFromGeoJSON(ST_AsGeoJSON(geom, %s)))"
)


def mapshaper_commands(npx: str, src: Path, out_dir: Path, interval_m: int) -> list[list[str]]:
    """One command: simplify once, with shared arcs, and never let a small unit vanish.

    No precision= here: rounding happens in PostGIS, on the grid the API serves,
    where every outline can be checked and repaired. rgint and uf are not dissolved
    here: they are dissolved from the snapped municipalities (see main), because
    snapping a dissolved state on its own collapsed a thin neck of Acre's outline.
    """
    return [
        [
            npx,
            "-y",
            MAPSHAPER,
            "-i",
            str(src),
            "snap",
            "-simplify",
            f"interval={interval_m}",
            "keep-shapes",
            "-o",
            str(out_dir / "municipality.geojson"),
            "format=geojson",
        ]
    ]


def code_mismatch(expected: set[str], got: set[str]) -> list[str]:
    """Codes lost or added between the export and a later stage (at most 10, sorted)."""
    return sorted(expected ^ got)[:10]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument(
        "--interval",
        type=int,
        default=DEFAULT_INTERVAL_M,
        help=f"mapshaper simplification interval in metres (default {DEFAULT_INTERVAL_M})",
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="build and check, but roll back instead of saving"
    )
    parser.add_argument(
        "--dump",
        type=Path,
        default=None,
        help="also copy mapshaper's simplified municipalities to this folder",
    )
    return parser.parse_args()


def export_mesh(cur, path: Path) -> dict[str, tuple[str, str]]:
    """Stream the full mesh to a GeoJSON file, one feature at a time.

    Returns each municipality's (rgint, cd_uf). The national mesh is about 440 MB
    of GeoJSON, too big to build as one string in Postgres (json_agg) or in Python.
    """
    parents: dict[str, tuple[str, str]] = {}
    cur.execute(
        "SELECT ibge_code::text, intermediate_region_code::text, LEFT(ibge_code::text, 2), "
        "ST_AsGeoJSON(geometry, 6) FROM municipalities "
        "WHERE geometry IS NOT NULL ORDER BY ibge_code"
    )
    with path.open("w", encoding="utf-8") as out:
        out.write('{"type":"FeatureCollection","features":[\n')
        first = True
        for ibge, rgint, cd_uf, geometry in cur:
            if not rgint:
                raise SystemExit(f"municipality {ibge} has no intermediate_region_code")
            props = json.dumps({"ibge_code": ibge})
            out.write(
                ("" if first else ",\n")
                + f'{{"type":"Feature","properties":{props},"geometry":{geometry}}}'
            )
            first = False
            parents[ibge] = (rgint, cd_uf)
        out.write("\n]}\n")
    return parents


def snap_until_served_valid(cur, where: str = "TRUE") -> None:
    """Snap and repair the outlines that would not survive being served, up to SNAP_ROUNDS."""
    for _ in range(SNAP_ROUNDS):
        cur.execute(
            f"UPDATE built_geom SET geom = {SNAP_SQL} WHERE ({where}) AND ({SERVED_INVALID_SQL})",
            (GRID_DEGREES, SERVED_DECIMALS),
        )
        if cur.rowcount == 0:
            return


def main() -> int:
    args = parse_args()
    url = os.environ.get("DATABASE_URL")
    if not url:
        # No development default: this script writes, and the wrong database would be rewritten.
        print("DATABASE_URL is not set.", file=sys.stderr)
        return 2
    npx = shutil.which("npx")
    if not npx:
        print("npx not found: mapshaper runs on Node.", file=sys.stderr)
        return 2

    import psycopg2
    from psycopg2.extras import execute_values

    conn = psycopg2.connect(url)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT to_regclass('public.monitor_unit_geometry') IS NOT NULL")
            if not cur.fetchone()[0]:
                print(
                    "Table monitor_unit_geometry missing: apply migration 045 first.",
                    file=sys.stderr,
                )
                return 2

        with tempfile.TemporaryDirectory(prefix="pilar-monitor-geom-") as tmp:
            src, out_dir = Path(tmp) / "full.geojson", Path(tmp)
            # A named (server-side) cursor streams the mesh instead of loading it whole.
            with conn.cursor(name="mesh") as stream:
                stream.itersize = 200
                parents = export_mesh(stream, src)
            expected = {
                "municipality": set(parents),
                "rgint": {r for r, _ in parents.values()},
                "uf": {u for _, u in parents.values()},
            }
            print(
                f"exported {len(expected['municipality'])} outlines, "
                f"{len(expected['rgint'])} rgint, {len(expected['uf'])} uf "
                f"({src.stat().st_size / 2**20:.0f} MB)"
            )

            env = {**os.environ, "NODE_OPTIONS": "--max-old-space-size=8192"}
            for cmd in mapshaper_commands(npx, src, out_dir, args.interval):
                subprocess.run(cmd, check=True, env=env)

            simplified = out_dir / "municipality.geojson"
            features = json.loads(simplified.read_text(encoding="utf-8"))["features"]
            got = {str(f["properties"]["ibge_code"]) for f in features}
            lost = code_mismatch(expected["municipality"], got)
            if lost or len(features) != len(got):
                print(f"mapshaper lost, added or split outlines: {lost}", file=sys.stderr)
                return 1
            if args.dump:
                args.dump.mkdir(parents=True, exist_ok=True)
                shutil.copy(simplified, args.dump / "municipality.geojson")
                print(f"dumped the simplified municipalities to {args.dump}")

        with conn.cursor() as cur:
            cur.execute(
                "CREATE TEMP TABLE built_geom (level text, code text, geom geometry) ON COMMIT DROP"
            )
            cur.execute(
                "CREATE TEMP TABLE parent (code text PRIMARY KEY, rgint text, cd_uf text) "
                "ON COMMIT DROP"
            )
            execute_values(
                cur,
                "INSERT INTO built_geom (level, code, geom) VALUES %s",
                [
                    ("municipality", str(f["properties"]["ibge_code"]), json.dumps(f["geometry"]))
                    for f in features
                ],
                template="(%s, %s, ST_SetSRID(ST_GeomFromGeoJSON(%s), 4674))",
                page_size=200,
            )
            execute_values(
                cur,
                "INSERT INTO parent (code, rgint, cd_uf) VALUES %s",
                [(code, rgint, cd_uf) for code, (rgint, cd_uf) in parents.items()],
                page_size=1000,
            )

            # Municipalities first: snap every one to the served grid, then repair. Shared
            # vertices snap to the same point on both sides, so neighbours still meet; a
            # repair works on one outline at a time and may move its side of a border.
            cur.execute(
                "SELECT code FROM built_geom WHERE NOT ST_IsValid(ST_SnapToGrid(geom, %s)) "
                "ORDER BY 1",
                (GRID_DEGREES,),
            )
            repaired = [r[0] for r in cur.fetchall()]
            if repaired:
                print(
                    f"note: {len(repaired)} municipalities needed ST_MakeValid after snapping to "
                    f"{GRID_DEGREES} deg; check their borders: {repaired[:20]}",
                    file=sys.stderr,
                )
            cur.execute(f"UPDATE built_geom SET geom = {SNAP_SQL}", (GRID_DEGREES,))
            snap_until_served_valid(cur)

            # Then rgint and uf, dissolved from the snapped municipalities: each is exactly
            # the union of its municipalities, and their vertices are already on the grid.
            for level, field in (("rgint", "rgint"), ("uf", "cd_uf")):
                cur.execute(
                    "INSERT INTO built_geom (level, code, geom) "
                    f"SELECT %s, p.{field}, "
                    "ST_Multi(ST_CollectionExtract(ST_UnaryUnion(ST_Collect(b.geom)), 3)) "
                    "FROM built_geom b JOIN parent p ON p.code = b.code "
                    f"WHERE b.level = 'municipality' GROUP BY p.{field}",
                    (level,),
                )
            snap_until_served_valid(cur, "level <> 'municipality'")

            cur.execute(
                f"SELECT level, code FROM built_geom WHERE {SERVED_INVALID_SQL} ORDER BY 1, 2",
                (SERVED_DECIMALS,),
            )
            still_bad = cur.fetchall()
            if still_bad:
                conn.rollback()
                print(
                    f"Rolled back: {len(still_bad)} outlines are not valid at "
                    f"{SERVED_DECIMALS} decimals after {SNAP_ROUNDS} snaps: {still_bad[:20]}",
                    file=sys.stderr,
                )
                return 1
            cur.execute("SELECT level, count(*) FROM built_geom GROUP BY level")
            counts = dict(cur.fetchall())
            short = {
                lv: counts.get(lv, 0) for lv in LEVELS if counts.get(lv, 0) != len(expected[lv])
            }
            if short:
                conn.rollback()
                print(f"Rolled back: unexpected counts {short}", file=sys.stderr)
                return 1

            cur.execute("DELETE FROM public.monitor_unit_geometry")
            cur.execute(
                "INSERT INTO public.monitor_unit_geometry (level, code, geom, interval_m) "
                "SELECT level, code, geom, %s FROM built_geom",
                (args.interval,),
            )
            cur.execute(
                "SELECT level, count(*), round(avg(ST_NPoints(geom))) "
                "FROM public.monitor_unit_geometry GROUP BY level ORDER BY level"
            )
            for level, n, avg_points in cur.fetchall():
                print(f"{level}: built {n}, all valid as served, average {avg_points} vertices")
            if args.dry_run:
                conn.rollback()
                print("Dry run: rolled back, nothing saved.")
                return 0
        conn.commit()
        print("saved. Restart the backend so the Monitor's geometry cache is rebuilt.")
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
