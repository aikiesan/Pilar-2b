"""Biomass Monitor: read bbp releases and shape them for the API.

Contract: docs/monitor/api-contract.md. Every value is passed through from the
bbp `v_*` views unchanged; nothing here computes a quantity. The Monitor shows
biomass only (area, production, residue): methane and factor-envelope columns
of `v_n1_municipal` are never selected.

Views hold the current release only. A request for another release reads
`bbp.v_<table>_all` when bbp publishes it, and answers `not_in_release`
otherwise.
"""

from __future__ import annotations

import csv
import io
import statistics
import unicodedata
from typing import Any, Iterable

CROPS = (
    "soybean",
    "sugarcane",
    "corn_2nd",
    "corn_1st",
    "cotton",
    "coffee",
    "citrus",
    "rice",
)
# bbp has no residue ratio for these crops.
NO_RESIDUE_RATIO = frozenset({"cotton", "rice"})
# Crops whose MapBiomas area comes (in part) from the second-crop rasters,
# which end in 2024 (bbp config/crops.yaml: mapbiomas_second_crop).
SECOND_CROP_RASTER = frozenset({"corn_2nd", "cotton"})
LEVELS = ("brazil", "uf", "rgint", "municipality")
METRICS = ("area", "production", "residue")
STAGE_ORDER = ("ingest", "harmonise", "reconcile", "inventory", "reach", "publish", "monitor")
SEARCH_LIMIT = 50

TIMESERIES_CSV = (
    "release_id",
    "crop",
    "level",
    "code",
    "metric",
    "source",
    "rule",
    "spatial_unit",
    "unit",
    "year",
    "value",
    "min",
    "max",
    "preliminary",
    "flag",
)


class MonitorError(Exception):
    """A contract error: becomes `{"code", "message"}` with this status."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def _not_in_release(what: str) -> MonitorError:
    return MonitorError(404, "not_in_release", f"{what} is not in this release")


# ---------------------------------------------------------------------------
# Releases
# ---------------------------------------------------------------------------


def _iso(ts: Any) -> str | None:
    if ts is None:
        return None
    return ts.isoformat().replace("+00:00", "Z")


def resolve_release(cur, release: str | None) -> dict:
    """The release row the request is about, with `current` telling which views apply."""
    cur.execute(
        "SELECT release_id, version, label, git_commit, year_start, year_end, "
        "loaded_at, is_current FROM bbp.release ORDER BY release_id"
    )
    rows = cur.fetchall()
    if not rows:
        raise MonitorError(404, "unknown_release", "no bbp release is loaded")
    current = next((r for r in rows if r["is_current"]), None)
    if release is None or release == "":
        if current is None:
            raise MonitorError(404, "unknown_release", "no bbp release is marked current")
        return dict(current)
    try:
        rid = int(release)
    except ValueError:
        raise MonitorError(400, "bad_param", "release must be an integer release_id")
    row = next((r for r in rows if r["release_id"] == rid), None)
    if row is None:
        raise MonitorError(404, "unknown_release", f"release {rid} does not exist")
    return dict(row)


# The bbp tables this service reads. `table` is formatted into SQL, so it is
# checked here and never left to the caller.
_ALLOWED_TABLES = frozenset({"crop_area", "municipality_attributes", "unit_ratios", "n1_municipal"})


def _view(cur, rel: dict, table: str) -> tuple[str, bool]:
    """(view name, needs a release_id filter) for a bbp table in this release."""
    if table not in _ALLOWED_TABLES:
        raise ValueError(f"not a Monitor table: {table}")
    if rel["is_current"]:
        return f"bbp.v_{table}", False
    cur.execute("SELECT to_regclass(%s) AS v", (f"bbp.v_{table}_all",))
    found = cur.fetchone()
    if found and found["v"]:
        return f"bbp.v_{table}_all", True
    raise MonitorError(
        404, "not_in_release", f"rows of release {rel['release_id']} are not published yet"
    )


def _from(cur, rel: dict, table: str) -> tuple[str, list]:
    """`FROM <view> WHERE <release filter>` and its params, ready to extend with AND."""
    name, filtered = _view(cur, rel, table)
    # Aliased `t`, so a query can read optional columns with to_jsonb(t).
    if filtered:
        return f"FROM {name} t WHERE release_id = %s", [rel["release_id"]]
    return f"FROM {name} t WHERE TRUE", []


def _preliminary_years(cur, rel: dict) -> list[int]:
    frm, params = _from(cur, rel, "crop_area")
    cur.execute(
        f"SELECT DISTINCT year::int AS year {frm} AND dec_preliminary ORDER BY 1",
        params,
    )
    return [r["year"] for r in cur.fetchall()]


def envelope(rel: dict) -> dict:
    return {"release_id": rel["release_id"], "release_label": rel["label"]}


def get_releases(cur) -> dict:
    current = resolve_release(cur, None)
    cur.execute(
        "SELECT release_id, version, label, git_commit, year_start, year_end, "
        "loaded_at, is_current FROM bbp.release ORDER BY release_id DESC"
    )
    rows = [dict(r) for r in cur.fetchall()]
    out = []
    for r in rows:
        try:
            prelim: list[int] | None = _preliminary_years(cur, r)
        except MonitorError:
            prelim = None  # this release's rows are not readable yet
        out.append(
            {
                "release_id": r["release_id"],
                "version": r["version"],
                "label": r["label"],
                "git_commit": r["git_commit"],
                "year_start": r["year_start"],
                "year_end": r["year_end"],
                "loaded_at": _iso(r["loaded_at"]),
                "is_current": r["is_current"],
                "preliminary_years": prelim,
                "files": [],
                "fidelity": None,
            }
        )
    return {**envelope(current), "releases": out}


# ---------------------------------------------------------------------------
# Crops and coverage
# ---------------------------------------------------------------------------

_SPAN_COLUMNS = {
    "mapbiomas_area": "a_obs_ha",
    "pam_planted": "a_dec_ha",
    "pam_harvested": "a_harv_ha",
    "pam_production": "prod_t",
}


def _spans(cur, rel: dict) -> dict[str, dict[str, list[int] | None]]:
    """crop -> source_key -> [first, last] year with a non-null value, or None."""
    frm, params = _from(cur, rel, "crop_area")
    parts = []
    for key, col in _SPAN_COLUMNS.items():
        parts.append(
            f"MIN(year) FILTER (WHERE {col} IS NOT NULL)::int AS {key}_lo, "
            f"MAX(year) FILTER (WHERE {col} IS NOT NULL)::int AS {key}_hi"
        )
    cur.execute(f"SELECT crop, {', '.join(parts)} {frm} GROUP BY crop", params)
    out: dict[str, dict[str, list[int] | None]] = {}
    for r in cur.fetchall():
        out[r["crop"]] = {
            key: ([r[f"{key}_lo"], r[f"{key}_hi"]] if r[f"{key}_lo"] is not None else None)
            for key in _SPAN_COLUMNS
        }
    return out


def get_crops(cur, release: str | None) -> dict:
    rel = resolve_release(cur, release)
    spans = _spans(cur, rel)
    crops = []
    for code in CROPS:
        s = spans.get(code)
        if s is None:
            continue
        pam = [
            y
            for key in ("pam_planted", "pam_harvested", "pam_production")
            if s[key]
            for y in s[key]
        ]
        crops.append(
            {
                "code": code,
                "has_observed": s["mapbiomas_area"] is not None,
                "has_residue": False,
                "years": {
                    "mapbiomas": s["mapbiomas_area"],
                    "pam": [min(pam), max(pam)] if pam else None,
                    "residue": None,
                },
            }
        )
    return {**envelope(rel), "crops": crops}


def get_coverage(cur, release: str | None) -> dict:
    """Interim coverage: which rows exist in the release. No value is computed."""
    rel = resolve_release(cur, release)
    spans = _spans(cur, rel)
    cells = []
    for crop in CROPS:
        s = spans.get(crop)
        if s is None:
            continue
        for key in ("mapbiomas_area", "pam_planted", "pam_harvested", "pam_production"):
            note = None
            if key == "mapbiomas_area":
                if s[key] is None:
                    note = "no_class"
                elif crop in SECOND_CROP_RASTER:
                    note = "ends_2024_second_crop_raster"
            cells.append(
                {
                    "crop": crop,
                    "source_key": key,
                    "available": s[key] is not None,
                    "years": s[key],
                    "modelled": False,
                    "note_key": note,
                }
            )
        cells.append(
            {
                "crop": crop,
                "source_key": "residue",
                "available": False,
                "years": None,
                "modelled": False,
                "note_key": "no_residue_ratio" if crop in NO_RESIDUE_RATIO else "not_in_release",
            }
        )
    return {**envelope(rel), "cells": cells}


COVERAGE_CSV = (
    "release_id",
    "crop",
    "source_key",
    "available",
    "year_first",
    "year_last",
    "modelled",
    "note_key",
)


def coverage_csv(payload: dict) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(COVERAGE_CSV)
    for c in payload["cells"]:
        first, last = c["years"] or ("", "")
        w.writerow(
            [payload["release_id"], c["crop"], c["source_key"], str(c["available"]).lower()]
            + [first, last, str(c["modelled"]).lower(), c["note_key"] or ""]
        )
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Areas
# ---------------------------------------------------------------------------


def _fold(text: str | None) -> str:
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(c for c in nfkd if not unicodedata.combining(c)).casefold()


def _attributes(cur, rel: dict) -> list[dict]:
    frm, params = _from(cur, rel, "municipality_attributes")
    cur.execute(
        f"SELECT geocode, name, uf, cd_uf, cd_rgint, nm_rgint {frm} ORDER BY geocode",
        params,
    )
    return [dict(r) for r in cur.fetchall()]


def _validate_level(level: str | None) -> str:
    if level not in LEVELS:
        raise MonitorError(400, "bad_param", f"level must be one of {', '.join(LEVELS)}")
    return level


def get_areas(
    cur, release: str | None, level: str | None, q: str | None, parent: str | None
) -> dict:
    rel = resolve_release(cur, release)
    level = _validate_level(level)
    if level == "brazil":
        return {**envelope(rel), "areas": [{"level": "brazil", "code": "BR", "name": None}]}

    rows = _attributes(cur, rel)
    if level == "uf":
        seen: dict[str, dict] = {}
        for r in rows:
            seen.setdefault(
                r["uf"],
                {"level": "uf", "code": r["uf"], "cd_uf": str(r["cd_uf"]), "name": None},
            )
        areas = sorted(seen.values(), key=lambda a: a["code"])
        if q:
            fq = _fold(q)
            areas = [a for a in areas if _fold(a["code"]).startswith(fq)]
        return {**envelope(rel), "areas": areas[:SEARCH_LIMIT] if q else areas}

    if parent:
        rows = [r for r in rows if parent in (r["uf"], str(r["cd_rgint"]))]

    if level == "rgint":
        seen = {}
        for r in rows:
            code = str(r["cd_rgint"])
            seen.setdefault(
                code, {"level": "rgint", "code": code, "name": r["nm_rgint"], "uf": r["uf"]}
            )
        areas = sorted(seen.values(), key=lambda a: a["code"])
    else:
        areas = [
            {
                "level": "municipality",
                "code": str(r["geocode"]),
                "name": r["name"],
                "uf": r["uf"],
                "rgint": str(r["cd_rgint"]),
            }
            for r in rows
        ]

    if q:
        fq = _fold(q)
        areas = [a for a in areas if _fold(a["name"]).startswith(fq)][:SEARCH_LIMIT]
    return {**envelope(rel), "areas": areas}


def _check_area(cur, rel: dict, level: str, code: str | None) -> str:
    if not code:
        raise MonitorError(400, "bad_param", "code is required")
    if level == "brazil":
        if code != "BR":
            raise MonitorError(404, "unknown_area", f"brazil has code BR, not {code}")
        return code
    rows = _attributes(cur, rel)
    known = {
        "uf": {r["uf"] for r in rows},
        "rgint": {str(r["cd_rgint"]) for r in rows},
        "municipality": {str(r["geocode"]) for r in rows},
    }[level]
    if code not in known:
        raise MonitorError(404, "unknown_area", f"no {level} with code {code}")
    return code


# ---------------------------------------------------------------------------
# Time series
# ---------------------------------------------------------------------------


def _year(value: str | None, name: str) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except ValueError:
        raise MonitorError(400, "bad_param", f"{name} must be a year")


# SIDRA flags the contract passes through; anything else bbp writes is null.
SIDRA_FLAGS = frozenset({"ok", "zero", "not_available", "not_applicable", "suppressed"})
# Read with to_jsonb(t): releases loaded before bbp kept the flags lack them.
_FLAG_SQL = (
    "to_jsonb(t) ->> 'dec_flag' AS dec_flag, to_jsonb(t) ->> 'harv_flag' AS harv_flag, "
    "to_jsonb(t) ->> 'prod_flag' AS prod_flag"
)


def _flag(r: dict, col: str | None) -> str | None:
    v = r.get(col) if col else None
    return v if v in SIDRA_FLAGS else None


def _points(
    rows: Iterable[dict],
    col: str,
    prelim: set[int],
    use_prelim: bool,
    flag_col: str | None = None,
) -> list[dict]:
    pts = []
    for r in rows:
        v = r[col]
        if v is None:
            continue
        pts.append(
            {
                "year": int(r["year"]),
                "value": v,
                "min": None,
                "max": None,
                "preliminary": use_prelim and int(r["year"]) in prelim,
                "flag": _flag(r, flag_col),
            }
        )
    return pts


def get_timeseries(
    cur,
    release: str | None,
    crop: str | None,
    level: str | None,
    code: str | None,
    metric: str | None,
    year_from: str | None,
    year_to: str | None,
) -> dict:
    rel = resolve_release(cur, release)
    if not crop:
        raise MonitorError(400, "bad_param", "crop is required")
    if crop not in CROPS:
        raise MonitorError(404, "unknown_crop", f"no crop {crop}")
    level = _validate_level(level)
    if metric not in METRICS:
        raise MonitorError(400, "bad_param", f"metric must be one of {', '.join(METRICS)}")
    y0, y1 = _year(year_from, "year_from"), _year(year_to, "year_to")
    if y0 is not None and y1 is not None and y0 > y1:
        raise MonitorError(400, "bad_param", "year_from is after year_to")
    code = _check_area(cur, rel, level, code)

    if metric == "residue":
        raise _not_in_release("residue")
    if level == "brazil":
        raise _not_in_release("Brazil totals")
    if metric == "production" and level != "municipality":
        raise _not_in_release(f"production at {level} level")

    prelim = set(_preliminary_years(cur, rel))
    yr_sql, yr_params = "", []
    if y0 is not None:
        yr_sql += " AND year >= %s"
        yr_params.append(y0)
    if y1 is not None:
        yr_sql += " AND year <= %s"
        yr_params.append(y1)

    frm, params = _from(cur, rel, "crop_area")
    cur.execute(f"SELECT 1 {frm} AND crop = %s AND a_obs_ha IS NOT NULL LIMIT 1", params + [crop])
    has_observed = cur.fetchone() is not None

    out: dict[str, Any] = {
        **envelope(rel),
        "crop": crop,
        "level": level,
        "code": code,
        "metric": metric,
        "unit": "ha" if metric == "area" else "t",
        "spatial_unit": level,
        "series": [],
        "harvested": None,
        "ratio": None,
    }

    obs: dict[str, Any]
    if metric == "area" and level == "municipality":
        cur.execute(
            f"SELECT year, a_obs_ha, a_dec_ha, a_harv_ha, {_FLAG_SQL} {frm} "
            f"AND crop = %s AND geocode = %s"
            f"{yr_sql} ORDER BY year",
            params + [crop, int(code)] + yr_params,
        )
        rows = cur.fetchall()
        obs = {
            "source": "mapbiomas",
            "rule": "mapbiomas_zonal_sum",
            "label_key": "observed",
            "points": _points(rows, "a_obs_ha", prelim, False),
        }
        dec = {
            "source": "pam",
            "rule": "pam_declared",
            "label_key": "declared",
            "points": _points(rows, "a_dec_ha", prelim, True, "dec_flag"),
        }
        out["harvested"] = {
            "source": "pam",
            "rule": "pam_declared",
            "points": _points(rows, "a_harv_ha", prelim, True, "harv_flag"),
        }
    elif metric == "area":
        ufrm, uparams = _from(cur, rel, "unit_ratios")
        cur.execute(
            f"SELECT year, a_obs_ha, a_dec_ha {ufrm} AND scale = %s AND unit = %s AND crop = %s"
            f"{yr_sql} ORDER BY year",
            uparams + [level, code, crop] + yr_params,
        )
        rows = cur.fetchall()
        obs = {
            "source": "mapbiomas",
            "rule": "sum_of_amc",
            "label_key": "observed",
            "points": _points(rows, "a_obs_ha", prelim, False),
        }
        dec = {
            "source": "pam",
            "rule": "sum_of_amc",
            "label_key": "declared",
            "points": _points(rows, "a_dec_ha", prelim, True),
        }
    else:  # production, municipality
        cur.execute(
            f"SELECT year, prod_t, {_FLAG_SQL} {frm} AND crop = %s AND geocode = %s"
            f"{yr_sql} ORDER BY year",
            params + [crop, int(code)] + yr_params,
        )
        dec = {
            "source": "pam",
            "rule": "pam_declared",
            "label_key": "declared",
            "points": _points(cur.fetchall(), "prod_t", prelim, True, "prod_flag"),
        }
        nfrm, nparams = _from(cur, rel, "n1_municipal")
        # One row per year: production repeats across feedstocks of a crop.
        cur.execute(
            f"SELECT DISTINCT ON (year) year, production_t {nfrm} AND crop = %s "
            f"AND geocode = %s AND variant = 'obs'{yr_sql} ORDER BY year, feedstock",
            nparams + [crop, int(code)] + yr_params,
        )
        obs_rows = cur.fetchall()
        obs = {
            "source": "mapbiomas",
            "rule": "obs_area_x_dec_yield",
            "label_key": "obs_area_x_yield",
            "points": _points(obs_rows, "production_t", prelim, False) if has_observed else [],
        }
        if has_observed and not obs_rows:
            obs["unavailable"] = "not_in_release"

    if not has_observed:
        obs["points"] = []
        obs["unavailable"] = "no_class"
    out["series"] = [obs, dec]

    if metric == "area":
        ufrm, uparams = _from(cur, rel, "unit_ratios")
        cur.execute(
            f"SELECT year, ratio {ufrm} AND scale = %s AND unit = %s AND crop = %s"
            f"{yr_sql} ORDER BY year",
            uparams + [level, code, crop] + yr_params,
        )
        out["ratio"] = {
            "unit": "1",
            "rule": "obs_over_dec",
            "points": [
                {
                    "year": int(r["year"]),
                    "value": r["ratio"],
                    "preliminary": int(r["year"]) in prelim,
                }
                for r in cur.fetchall()
                if r["ratio"] is not None
            ],
        }
    return out


def timeseries_csv(payload: dict) -> str:
    """One row per value. Harvested and ratio rows say so in `metric`."""
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(TIMESERIES_CSV)
    base = [payload["release_id"], payload["crop"], payload["level"], payload["code"]]

    def emit(metric, source, rule, unit, points):
        for p in points:
            w.writerow(
                base
                + [metric, source, rule, payload["spatial_unit"], unit, p["year"]]
                + [_cell(p["value"]), _cell(p.get("min")), _cell(p.get("max"))]
                + [str(bool(p.get("preliminary"))).lower(), p.get("flag") or ""]
            )

    for s in payload["series"]:
        emit(payload["metric"], s["source"], s["rule"], payload["unit"], s["points"])
    if payload.get("harvested"):
        h = payload["harvested"]
        emit("area_harvested", h["source"], h["rule"], payload["unit"], h["points"])
    if payload.get("ratio"):
        r = payload["ratio"]
        emit("ratio", "", r["rule"], r["unit"], r["points"])
    return buf.getvalue()


def _cell(v: Any) -> str:
    return "" if v is None else repr(v) if isinstance(v, float) else str(v)


# ---------------------------------------------------------------------------
# Checks
# ---------------------------------------------------------------------------


def get_checks(cur, release: str | None) -> dict:
    rel = resolve_release(cur, release)
    # The manifest is read here only: every other route skips the JSONB.
    cur.execute("SELECT manifest FROM bbp.release WHERE release_id = %s", (rel["release_id"],))
    row = cur.fetchone()
    manifest = (row or {}).get("manifest") or {}
    checks = manifest.get("checks") or {}
    order = {s: i for i, s in enumerate(STAGE_ORDER)}
    stages, findings = [], []
    for stage in sorted(checks, key=lambda s: (order.get(s, len(order)), s)):
        c = checks[stage] or {}
        failed = c.get("failed") or []
        warnings = c.get("warnings") or []
        stages.append(
            {
                "stage": stage,
                "group": stage,
                "pass": int(c.get("passed") or 0),
                "warn": len(warnings),
                "error": len(failed),
            }
        )
        findings += [
            {"stage": stage, "name": n, "severity": "error", "detail": None} for n in failed
        ]
        findings += [
            {"stage": stage, "name": n, "severity": "warn", "detail": None} for n in warnings
        ]
    inputs = [
        {"path": path, "sha256": (meta or {}).get("sha256"), "bytes": (meta or {}).get("bytes")}
        for path, meta in sorted((manifest.get("inputs") or {}).items())
    ]
    return {
        **envelope(rel),
        "release": {
            "version": rel["version"],
            "git_commit": rel["git_commit"],
            "loaded_at": _iso(rel["loaded_at"]),
            "years": [rel["year_start"], rel["year_end"]],
            "inputs": inputs,
        },
        "stages": stages,
        "findings": findings,
    }


# ---------------------------------------------------------------------------
# Map: geometry once per release, values per request
# ---------------------------------------------------------------------------

MAP_LEVELS = ("municipality", "rgint", "uf")
MAP_SOURCES = ("mapbiomas", "pam", "ratio")
# Fixed classes for observed / declared, symmetric on a log scale around 1.
RATIO_BREAKS = [0.5, 0.8, 1.25, 2.0]
# The national view does not need bbp's 0.004 deg outlines: simplified again
# to 0.008 deg (~900 m) with 3 decimals (~110 m), the municipality layer drops
# from 3.5 MB to about 1 MB gzipped. Simplification is per feature, so hairline
# gaps can show between neighbours at street zoom; TopoJSON is the follow-up
# if that matters. rgint and uf are dissolved first, then simplified.
MUNICIPALITY_SIMPLIFY = 0.008
GEOMETRY_KINDS = ("outline", "point")
# Points are one coordinate per unit, so they keep 4 decimals (~11 m).
POINT_DECIMALS = 4
DISSOLVE_SIMPLIFY = 0.01
GEOJSON_DECIMALS = 3


def _validate_map_level(level: str | None) -> str:
    if level not in MAP_LEVELS:
        raise MonitorError(400, "bad_param", f"level must be one of {', '.join(MAP_LEVELS)}")
    return level


def get_geometry(cur, release: str | None, level: str | None, kind: str | None = None) -> dict:
    """Simplified outlines, EPSG:4674 lon/lat rounded to GEOJSON_DECIMALS.

    Read from bbp.municipality_geom (IBGE codes) joined to the release's
    municipality attributes; rgint and uf are dissolved from it.
    kind=point (municipality only) gives one point per municipality,
    ST_PointOnSurface of the unsimplified outline, so it always falls
    inside the unit (a centroid can fall outside a concave one).
    """
    kind = kind or "outline"
    if kind not in GEOMETRY_KINDS:
        raise MonitorError(400, "bad_param", f"kind must be one of {', '.join(GEOMETRY_KINDS)}")
    rel = resolve_release(cur, release)
    level = _validate_map_level(level)
    if kind == "point" and level != "municipality":
        raise MonitorError(400, "bad_param", "kind=point is only offered at municipality level")
    frm, params = _from(cur, rel, "municipality_attributes")
    join = f"FROM bbp.municipality_geom g JOIN (SELECT * {frm}) a USING (geocode)"
    if kind == "point":
        sql = (
            "SELECT a.geocode::text AS code, a.name, a.uf, a.cd_rgint::text AS rgint, "
            "ST_AsGeoJSON(ST_PointOnSurface(g.geom), %s, 0)::json "
            f"AS geometry {join} ORDER BY a.geocode"
        )
        props = ("code", "name", "uf", "rgint")
        params = [POINT_DECIMALS] + params
    elif level == "municipality":
        sql = (
            "SELECT a.geocode::text AS code, a.name, a.uf, a.cd_rgint::text AS rgint, "
            "ST_AsGeoJSON(ST_SimplifyPreserveTopology(g.geom, %s), %s, 0)::json "
            f"AS geometry {join} ORDER BY a.geocode"
        )
        props = ("code", "name", "uf", "rgint")
        params = [MUNICIPALITY_SIMPLIFY, GEOJSON_DECIMALS] + params
    elif level == "rgint":
        sql = (
            "SELECT a.cd_rgint::text AS code, MIN(a.nm_rgint) AS name, MIN(a.uf) AS uf, "
            "ST_AsGeoJSON(ST_SimplifyPreserveTopology(ST_Union(g.geom), %s), %s, 0)::json "
            f"AS geometry {join} GROUP BY a.cd_rgint ORDER BY a.cd_rgint"
        )
        props = ("code", "name", "uf")
        params = [DISSOLVE_SIMPLIFY, GEOJSON_DECIMALS] + params
    else:
        sql = (
            "SELECT a.uf AS code, MIN(a.cd_uf)::text AS cd_uf, "
            "ST_AsGeoJSON(ST_SimplifyPreserveTopology(ST_Union(g.geom), %s), %s, 0)::json "
            f"AS geometry {join} GROUP BY a.uf ORDER BY a.uf"
        )
        props = ("code", "cd_uf")
        params = [DISSOLVE_SIMPLIFY, GEOJSON_DECIMALS] + params
    cur.execute(sql, params)
    features = [
        {
            "type": "Feature",
            "id": r["code"],
            "properties": {"level": level, **{k: r[k] for k in props}},
            "geometry": r["geometry"],
        }
        for r in cur.fetchall()
    ]
    return {
        **envelope(rel),
        "level": level,
        "kind": kind,
        "crs": "EPSG:4674",
        "type": "FeatureCollection",
        "features": features,
    }


def _quantile_breaks(values: list) -> list[float] | None:
    """Four inner edges of five quantile classes over the positive values.

    Interim: bbp will publish breaks; until then the API computes them and
    says so (`breaks_source: "api_interim"`). Zeros and nulls get their own
    legend swatches and are left out.
    """
    pos = sorted(v for v in values if v is not None and v > 0)
    if len(pos) < 5:
        return None
    return statistics.quantiles(pos, n=5, method="inclusive")


def _map_codes(cur, rel: dict, level: str) -> list[str]:
    rows = _attributes(cur, rel)
    if level == "municipality":
        return [str(r["geocode"]) for r in rows]
    if level == "rgint":
        return sorted({str(r["cd_rgint"]) for r in rows})
    return sorted({r["uf"] for r in rows})


def _map_rows(cur, rel, crop, metric, source, level, y) -> tuple[str, list[dict]]:
    """(rule, rows of {code, value}) for one map request."""
    frm, params = _from(cur, rel, "crop_area")
    if metric == "area" and level == "municipality" and source != "ratio":
        col = "a_obs_ha" if source == "mapbiomas" else "a_dec_ha"
        cur.execute(
            f"SELECT geocode::text AS code, {col} AS value {frm} AND crop = %s AND year = %s",
            params + [crop, y],
        )
        return ("mapbiomas_zonal_sum" if source == "mapbiomas" else "pam_declared"), cur.fetchall()
    if metric == "area":
        col = {"mapbiomas": "a_obs_ha", "pam": "a_dec_ha", "ratio": "ratio"}[source]
        ufrm, uparams = _from(cur, rel, "unit_ratios")
        cur.execute(
            f"SELECT unit AS code, {col} AS value {ufrm} AND scale = %s AND crop = %s "
            "AND year = %s",
            uparams + [level, crop, y],
        )
        return ("obs_over_dec" if source == "ratio" else "sum_of_amc"), cur.fetchall()
    if source == "pam":  # production, municipality
        cur.execute(
            f"SELECT geocode::text AS code, prod_t AS value {frm} AND crop = %s AND year = %s",
            params + [crop, y],
        )
        return "pam_declared", cur.fetchall()
    nfrm, nparams = _from(cur, rel, "n1_municipal")  # production, mapbiomas, municipality
    cur.execute(
        f"SELECT DISTINCT ON (geocode) geocode::text AS code, production_t AS value {nfrm} "
        "AND crop = %s AND year = %s AND variant = 'obs' ORDER BY geocode, feedstock",
        nparams + [crop, y],
    )
    return "obs_area_x_dec_yield", cur.fetchall()


def get_map(
    cur,
    release: str | None,
    crop: str | None,
    metric: str | None,
    source: str | None,
    year: str | None,
    level: str | None,
) -> dict:
    rel = resolve_release(cur, release)
    if not crop:
        raise MonitorError(400, "bad_param", "crop is required")
    if crop not in CROPS:
        raise MonitorError(404, "unknown_crop", f"no crop {crop}")
    if metric not in METRICS:
        raise MonitorError(400, "bad_param", f"metric must be one of {', '.join(METRICS)}")
    if source not in MAP_SOURCES:
        raise MonitorError(400, "bad_param", f"source must be one of {', '.join(MAP_SOURCES)}")
    level = _validate_map_level(level)
    y = _year(year, "year")
    if source == "ratio" and metric != "area":
        raise MonitorError(400, "bad_param", "source=ratio is defined for metric=area only")
    if metric == "residue":
        raise _not_in_release("residue")
    if metric == "production" and level != "municipality":
        raise _not_in_release(f"production at {level} level")

    prelim = set(_preliminary_years(cur, rel))
    frm, params = _from(cur, rel, "crop_area")
    cur.execute(f"SELECT 1 {frm} AND crop = %s AND a_obs_ha IS NOT NULL LIMIT 1", params + [crop])
    has_observed = cur.fetchone() is not None
    needs_observed = source in ("mapbiomas", "ratio")
    if y is None:
        # The latest year this source has: the second-crop rasters stop at 2024
        # while PAM goes on, so a year that is all null for MapBiomas is skipped.
        if needs_observed and has_observed:
            has = "a_obs_ha IS NOT NULL"
        elif source == "pam":
            has = "a_dec_ha IS NOT NULL" if metric == "area" else "prod_t IS NOT NULL"
        else:
            has = "TRUE"
        cur.execute(
            f"SELECT DISTINCT year::int AS year {frm} AND crop = %s AND {has} ORDER BY 1",
            params + [crop],
        )
        years = [r["year"] for r in cur.fetchall() if r["year"] not in prelim]
        if not years:
            raise _not_in_release(f"{crop} years")
        y = years[-1]

    unavailable = None
    if needs_observed and not has_observed:
        if source == "ratio":
            rule = "obs_over_dec"
        elif metric == "production":
            rule = "obs_area_x_dec_yield"
        else:
            rule = "mapbiomas_zonal_sum" if level == "municipality" else "sum_of_amc"
        rows, unavailable = [], "no_class"
    else:
        rule, rows = _map_rows(cur, rel, crop, metric, source, level, y)
        if not rows and metric == "production" and source == "mapbiomas":
            unavailable = "not_in_release"

    # bbp drops rows whose values are all zero or null, so a municipality with
    # no row is null here ("zero or not reported"), never a made-up 0.
    found = {r["code"]: r["value"] for r in rows}
    values = {code: found.get(code) for code in _map_codes(cur, rel, level)}
    vals = list(values.values())
    # A row is kept when any of its columns is non-zero, so a 0 appears only
    # where the other source was not 0: counting it would make one source's
    # count depend on the other. Units with a positive value are counted; a
    # ratio counts whenever it is there (0 means nothing observed).
    with_value = sum(v is not None and (source == "ratio" or v > 0) for v in vals)
    if source == "ratio":
        breaks, classing, breaks_source = list(RATIO_BREAKS), "fixed", "fixed"
    else:
        breaks, classing, breaks_source = _quantile_breaks(vals), "quantile", "api_interim"
    out = {
        **envelope(rel),
        "crop": crop,
        "metric": metric,
        "source": source,
        "year": y,
        "level": level,
        "unit": "1" if source == "ratio" else {"area": "ha", "production": "t"}[metric],
        "rule": rule,
        "spatial_unit": level,
        "preliminary": source != "mapbiomas" and y in prelim,
        "values": values,
        "counts": {"with_value": with_value, "total": len(vals)},
        "breaks": breaks,
        "classing": classing,
        "breaks_source": breaks_source,
    }
    if unavailable:
        out["unavailable"] = unavailable
    return out
