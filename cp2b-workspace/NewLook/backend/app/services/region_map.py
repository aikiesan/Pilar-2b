"""The immediate region's map (PR 5b design, section 5.1).

The frame is the envelope of every municipality in the region (Lucas's rule),
fitted with the profile map's machinery: the same projection, clip, simplify
and state-border queries; only the polygon query is the region's own, since
the profile's is tied to one municipality and its neighbours. Members are
labelled; the municipalities around them are drawn in grey without labels.
"""

from __future__ import annotations

from psycopg2.extras import RealDictCursor

from app.services.municipality_profile import _FRAME_CTE, _STATES_SQL, _frame_params
from app.services.profile_map import (
    MAP_H,
    MAP_W,
    Feature,
    Proj,
    frame_from_bbox,
    place_labels,
    scale_bar,
)

_REGION_SQL = """
    SELECT ibge_code, immediate_region AS name, uf FROM municipalities
    WHERE immediate_region_code = %s
"""

_REGION_EXTENT_SQL = """
    SELECT ST_XMin(e) AS minx, ST_YMin(e) AS miny, ST_XMax(e) AS maxx, ST_YMax(e) AS maxy
    FROM (SELECT ST_Extent(geometry) AS e FROM municipalities
          WHERE immediate_region_code = %s AND geometry IS NOT NULL) s
"""

# Members at the neighbour tolerance, the rest at the background one; the
# label inputs match the profile's polygon query.
_REGION_POLYGONS_SQL = _FRAME_CTE + """
    SELECT ibge_code, municipality_name, uf, ST_Area(geometry) AS area,
           CASE WHEN ibge_code = ANY(%(members)s)
                THEN ST_AsSVG(ST_SimplifyPreserveTopology(p, %(tol_near)s), 0, 0)
                ELSE ST_AsSVG(ST_SimplifyPreserveTopology(p, %(tol_far)s), 0, 0)
           END AS d,
           ST_X(ST_PointOnSurface(p)) AS lx, -ST_Y(ST_PointOnSurface(p)) AS ly,
           ST_XMax(p) - ST_XMin(p) AS bw, -ST_YMax(p) AS top, -ST_YMin(p) AS bottom
    FROM shown
"""


def _float_or_none(value) -> float | None:
    return None if value is None else float(value)


def shape_region_map(
    proj: Proj, region: dict, polygon_rows: list[dict], member_codes: set[str], state_rows
) -> dict:
    """The response body: members, the municipalities around them, borders,
    member labels (no capital or inset corner on this map) and the scale bar."""
    members, others, features = [], [], []
    for r in polygon_rows:
        code = str(r["ibge_code"])
        is_member = code in member_codes
        features.append(
            Feature(
                code,
                r["municipality_name"],
                r["uf"],
                float(r["lx"]),
                float(r["ly"]),
                float(r["area"] or 0),
                "member" if is_member else "outside",
                bw=_float_or_none(r.get("bw")),
                top=_float_or_none(r.get("top")),
                bottom=_float_or_none(r.get("bottom")),
            )
        )
        base = {"ibge_code": code, "name": r["municipality_name"]}
        if is_member:
            members.append(dict(base, d=r["d"]))
        else:
            others.append(dict(base, uf=r["uf"], d=r["d"]))
    return {
        "region": region,
        "map": {
            "viewbox": f"0 0 {MAP_W} {MAP_H}",
            "members": members,
            "others": others,
            "states": [{"uf": s["uf"], "d": s["d"]} for s in state_rows],
            "labels": place_labels(features, region["uf"], reserve_corners=False),
            "scale": scale_bar(proj.px_per_km),
        },
    }


def build_region_map(conn, code: str) -> dict | None:
    """The map of immediate region `code` (6 digits); None when the region has
    no municipality or no geometry."""
    cur = conn.cursor(cursor_factory=RealDictCursor)
    try:
        cur.execute(_REGION_SQL, (code,))
        rows = cur.fetchall()
        if not rows:
            return None
        region = {"code": code, "name": rows[0]["name"], "uf": rows[0]["uf"]}
        member_codes = {str(r["ibge_code"]) for r in rows}
        cur.execute(_REGION_EXTENT_SQL, (code,))
        ext = cur.fetchone()
        if not ext or ext["minx"] is None:
            return None
        frame = frame_from_bbox(ext["minx"], ext["miny"], ext["maxx"], ext["maxy"])
        proj = Proj.fit(*frame, MAP_W, MAP_H)
        params = dict(_frame_params(proj), members=list(member_codes))
        cur.execute(_REGION_POLYGONS_SQL, params)
        polygons = cur.fetchall()
        states: list[dict] = []
        if len({r["uf"] for r in polygons}) > 1:
            cur.execute(_STATES_SQL, dict(params, self_uf=region["uf"]))
            states = [r for r in cur.fetchall() if r["d"]]
        return shape_region_map(proj, region, polygons, member_codes, states)
    finally:
        cur.close()
