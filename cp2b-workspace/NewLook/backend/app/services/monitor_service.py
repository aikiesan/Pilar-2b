"""Biomass Monitor: read bbp releases and shape them for the API.

Contract: docs/monitor/api-contract.md. Every value is passed through from the
bbp `v_*` views unchanged; nothing here computes a quantity. The Monitor shows
biomass only (area, production, residue) and never reads `v_n1_municipal`.

Views hold the current release only. A request for another release reads
`bbp.v_<table>_all` when bbp publishes it, and answers `not_in_release`
otherwise.

The Monitor tables (`biomass_by_unit`, `map_breaks`, `source_coverage`,
`checks`, bbp PR #7) are read when the release has them (`_published`). A
release loaded before them keeps the interim answers: `not_in_release` for
residue, Brazil totals and upper-level production, API quantiles, coverage
from the rows that exist and checks from the manifest.

Residue is PAM residue only. MapBiomas residue (observed area x declared
yield x residue ratio) is a modelled value, so it is neither mapped nor
charted (decided 2026-12-09).
"""

from __future__ import annotations

import csv
import io
import statistics
import unicodedata
from typing import Any, Iterable

from app.services.regions import region_ufs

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
# bbp's check groups in pipeline order (its `checks` table); stages such as
# plants and scale belong to the reach group.
GROUP_ORDER = ("ingest", "harmonise", "reconcile", "inventory", "reach", "monitor", "publish")
SEARCH_LIMIT = 50
YEAR_MIN, YEAR_MAX = 1900, 2100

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
    "aggregation",
    "residue_basis",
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
_ALLOWED_TABLES = frozenset(
    {
        "crop_area",
        "municipality_attributes",
        "unit_ratios",
        "biomass_by_unit",
        "map_breaks",
        "source_coverage",
        "checks",
    }
)


def _published(cur, rel: dict, table: str) -> bool:
    """True when this release has rows in the bbp table (its view exists and is not empty).

    The Monitor tables arrived with bbp PR #7: a database or a release loaded
    before them answers False, and the route keeps its interim answer.
    """
    if table not in _ALLOWED_TABLES:
        raise ValueError(f"not a Monitor table: {table}")
    name = f"bbp.v_{table}" if rel["is_current"] else f"bbp.v_{table}_all"
    cur.execute("SELECT to_regclass(%s) AS v", (name,))
    found = cur.fetchone()
    if not (found and found["v"]):
        return False
    if rel["is_current"]:
        cur.execute(f"SELECT EXISTS (SELECT 1 FROM {name}) AS e")
    else:
        cur.execute(
            f"SELECT EXISTS (SELECT 1 FROM {name} WHERE release_id = %s) AS e",
            (rel["release_id"],),
        )
    row = cur.fetchone()
    return bool(row and row["e"])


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
    """The release an answer was read from: every answer with bbp data carries these three."""
    return {
        "release_id": rel["release_id"],
        "release_label": rel["label"],
        "release_version": rel["version"],
    }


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


SOURCE_KEYS = ("mapbiomas_area", "pam_planted", "pam_harvested", "pam_production", "residue")
_PAM_KEYS = ("pam_planted", "pam_harvested", "pam_production")


def _coverage_cells(cur, rel: dict) -> list[dict]:
    """Coverage cells from bbp's `source_coverage` at municipality scale.

    A cell is available when some year has a unit with a value; `years` is the
    first and last such year. `modelled` and `note_key` are bbp's.
    """
    frm, params = _from(cur, rel, "source_coverage")
    cur.execute(
        "SELECT crop, source_key, "
        "MIN(year) FILTER (WHERE units_with_value > 0)::int AS lo, "
        "MAX(year) FILTER (WHERE units_with_value > 0)::int AS hi, "
        "BOOL_OR(modelled) AS modelled, MAX(note_key) AS note_key "
        f"{frm} AND scale = 'municipality' GROUP BY crop, source_key",
        params,
    )
    found = {(r["crop"], r["source_key"]): r for r in cur.fetchall()}
    cells = []
    for crop in CROPS:
        for key in SOURCE_KEYS:
            r = found.get((crop, key))
            if r is None:
                continue
            years = [r["lo"], r["hi"]] if r["lo"] is not None else None
            cells.append(
                {
                    "crop": crop,
                    "source_key": key,
                    "available": years is not None,
                    "years": years,
                    "modelled": bool(r["modelled"]),
                    "note_key": r["note_key"],
                }
            )
    return cells


def _span(cells: list[dict]) -> list[int] | None:
    years = [y for c in cells if c["years"] for y in c["years"]]
    return [min(years), max(years)] if years else None


def _crops_from_coverage(cur, rel: dict) -> list[dict]:
    by_crop: dict[str, dict[str, dict]] = {}
    for c in _coverage_cells(cur, rel):
        by_crop.setdefault(c["crop"], {})[c["source_key"]] = c
    crops = []
    for code in CROPS:
        cells = by_crop.get(code)
        if cells is None:
            continue
        obs, res = cells.get("mapbiomas_area"), cells.get("residue")
        crops.append(
            {
                "code": code,
                "has_observed": bool(obs and obs["available"]),
                "has_residue": bool(res and res["available"]),
                "years": {
                    "mapbiomas": obs["years"] if obs else None,
                    "pam": _span([cells[k] for k in _PAM_KEYS if k in cells]),
                    "residue": res["years"] if res else None,
                },
            }
        )
    return crops


def get_crops(cur, release: str | None) -> dict:
    rel = resolve_release(cur, release)
    if _published(cur, rel, "source_coverage"):
        return {**envelope(rel), "crops": _crops_from_coverage(cur, rel)}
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
    """Coverage from bbp's `source_coverage`; interim (which rows exist) before it."""
    rel = resolve_release(cur, release)
    if _published(cur, rel, "source_coverage"):
        return {**envelope(rel), "cells": _coverage_cells(cur, rel)}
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
        y = int(value)
    except ValueError:
        raise MonitorError(400, "bad_param", f"{name} must be a year")
    # A year bbp could hold: a typo such as 0, -5 or 20244 is a bad request, never an empty answer.
    if not YEAR_MIN <= y <= YEAR_MAX:
        raise MonitorError(400, "bad_param", f"{name} must be a year from {YEAR_MIN} to {YEAR_MAX}")
    return y


# SIDRA flags the contract passes through; anything else bbp writes is null.
SIDRA_FLAGS = frozenset({"ok", "zero", "not_available", "not_applicable", "suppressed"})
# The ones that say why there is no value, and bbp's own `no_record`: IBGE has no row at all.
MISSING_FLAGS = (SIDRA_FLAGS - {"ok", "zero"}) | {"no_record"}
# Read with to_jsonb(t): releases loaded before bbp kept the flags lack them.
_FLAG_SQL = (
    "to_jsonb(t) ->> 'dec_flag' AS dec_flag, to_jsonb(t) ->> 'harv_flag' AS harv_flag, "
    "to_jsonb(t) ->> 'prod_flag' AS prod_flag"
)


def _flag(r: dict, col: str | None) -> str | None:
    v = r.get(col) if col else None
    return v if v in SIDRA_FLAGS | MISSING_FLAGS else None


def _points(
    rows: Iterable[dict],
    col: str,
    prelim: set[int],
    use_prelim: bool,
    flag_col: str | None = None,
) -> list[dict]:
    """One point per year with a value, or with the reason for having none (value null)."""
    pts = []
    for r in rows:
        v = r[col]
        flag = _flag(r, flag_col)
        if v is None and flag not in MISSING_FLAGS:
            continue
        if v is not None and flag == "no_record":
            flag = None  # a value is a record
        pts.append(
            {
                "year": int(r["year"]),
                "value": v,
                "min": None,
                "max": None,
                "preliminary": use_prelim and int(r["year"]) in prelim,
                "flag": flag,
            }
        )
    return pts


# biomass_by_unit: the API's level names to bbp's scales, and the two sources
# as fixed SQL text (the source is never formatted from the request).
_BBU_SCALE = {"brazil": "nation", "uf": "uf", "rgint": "rgint", "municipality": "municipality"}
_BBU_SOURCE_SQL = {"mapbiomas": "source = 'mapbiomas'", "pam": "source = 'pam'"}
_BBU_METRIC_SQL = {
    "area": "metric = 'area'",
    "production": "metric = 'production'",
    "residue": "metric = 'residue'",
}


def _bbu_rows(
    cur,
    rel: dict,
    level: str,
    crop: str,
    metric: str,
    source: str,
    *,
    code: str | None = None,
    year: int | None = None,
    extra: tuple[str, list] = ("", []),
) -> list[dict]:
    """Rows of `biomass_by_unit` for one unit (code) or one year, ordered by year."""
    frm, params = _from(cur, rel, "biomass_by_unit")
    sql = (
        "SELECT year, unit AS code, value_ref, value_ref AS value, value_min, value_max, "
        f"rule, aggregation, residue_basis {frm} AND scale = %s AND crop = %s "
        f"AND {_BBU_METRIC_SQL[metric]} AND {_BBU_SOURCE_SQL[source]}"
    )
    params = params + [_BBU_SCALE[level], crop]
    if code is not None:
        sql += " AND unit = %s"
        params.append(code)
    if year is not None:
        sql += " AND year = %s"
        params.append(year)
    sql += extra[0] + " ORDER BY year, unit"
    cur.execute(sql, params + list(extra[1]))
    return cur.fetchall()


def _region_rows(
    cur, rel: dict, ufs: list[str], crop: str, metric: str, source: str, extra: tuple[str, list]
) -> list[dict]:
    """A region's yearly totals: the sum of its states' rows of `biomass_by_unit`.

    A year in which no state has a value has no row. The states' ranges are not
    added up: bbp gives no range for a region.
    """
    frm, params = _from(cur, rel, "biomass_by_unit")
    cur.execute(
        "SELECT year, sum(value_ref) AS value_ref, NULL::float8 AS value_min, "
        "NULL::float8 AS value_max, min(rule) AS rule, 'sum_of_municipal' AS aggregation, "
        f"min(residue_basis) AS residue_basis {frm} AND scale = %s AND unit = ANY(%s) "
        f"AND crop = %s AND {_BBU_METRIC_SQL[metric]} AND {_BBU_SOURCE_SQL[source]}"
        f"{extra[0]} GROUP BY year HAVING count(value_ref) > 0 ORDER BY year",
        params + [_BBU_SCALE["uf"], ufs, crop] + list(extra[1]),
    )
    return cur.fetchall()


def get_place_crops(cur, release: str | None, ufs: list[str]) -> dict:
    """What a state or a region grows: each crop's years with a value there, of either source
    and of each one apart, and its declared area in the last final year.
    A crop it never had is `null`, never 0.
    """
    rel = resolve_release(cur, release)
    if not _published(cur, rel, "biomass_by_unit"):
        raise _not_in_release("the crops of a place")
    prelim = set(_preliminary_years(cur, rel))
    final = [y for y in range(rel["year_start"], rel["year_end"] + 1) if y not in prelim]
    year = final[-1] if final else rel["year_end"]
    frm, params = _from(cur, rel, "biomass_by_unit")
    by_source = " ".join(
        f"min(year) FILTER (WHERE {sql})::int AS {source}_first, "
        f"max(year) FILTER (WHERE {sql})::int AS {source}_last,"
        for source, sql in _BBU_SOURCE_SQL.items()
    )
    cur.execute(
        f"SELECT crop, min(year)::int AS first, max(year)::int AS last, {by_source} "
        "sum(value_ref) FILTER (WHERE source = 'pam' AND year = %s) AS area_ha "
        f"{frm} AND scale = %s AND unit = ANY(%s) AND {_BBU_METRIC_SQL['area']} "
        "AND value_ref > 0 GROUP BY crop",
        [year] + params + [_BBU_SCALE["uf"], ufs],
    )
    found = {r["crop"]: r for r in cur.fetchall()}

    def span(row: dict | None, prefix: str = "") -> list[int] | None:
        first = row and row[f"{prefix}first"]
        return [first, row[f"{prefix}last"]] if row and first is not None else None

    return {
        **envelope(rel),
        "year": year,
        "crops": [
            {
                "code": crop,
                "years": span(found.get(crop)),
                "sources": {s: span(found.get(crop), f"{s}_") for s in ("pam", "mapbiomas")},
                "area_ha": found[crop]["area_ha"] if crop in found else None,
            }
            for crop in CROPS
        ],
    }


def _bbu_any(cur, rel: dict, crop: str, metric: str) -> dict | None:
    """Any PAM row of this metric for the crop, at any scale, or None when bbp has none.

    Residue has one basis per crop, so a unit or year without a row still
    reads the crop's basis here.
    """
    frm, params = _from(cur, rel, "biomass_by_unit")
    cur.execute(
        f"SELECT residue_basis {frm} AND crop = %s AND {_BBU_METRIC_SQL[metric]} "
        f"AND {_BBU_SOURCE_SQL['pam']} LIMIT 1",
        params + [crop],
    )
    return cur.fetchone()


def _bbu_series(
    rows: list[dict],
    source: str,
    rule: str,
    label_key: str,
    prelim: set[int],
    aggregation: str,
    residue: bool,
) -> dict:
    """A series from biomass_by_unit rows; rule and aggregation are bbp's when it has rows."""
    first = rows[0] if rows else {}
    series = {
        "source": source,
        "rule": first.get("rule") or rule,
        "label_key": label_key,
        "aggregation": first.get("aggregation") or aggregation,
        "points": [
            {
                "year": int(r["year"]),
                "value": r["value_ref"],
                "min": r["value_min"],
                "max": r["value_max"],
                "preliminary": source == "pam" and int(r["year"]) in prelim,
                "flag": None,
            }
            for r in rows
            if r["value_ref"] is not None
        ],
    }
    if residue:
        series["residue_basis"] = first.get("residue_basis")
    return series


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
    ufs: list[str] | None = None
    if level == "region":
        # A region has no rows of its own: its totals are the sum of its states'.
        ufs = region_ufs(code)
        if ufs is None:
            raise MonitorError(404, "unknown_area", f"no region with code {code}")
    else:
        level = _validate_level(level)
    if metric not in METRICS:
        raise MonitorError(400, "bad_param", f"metric must be one of {', '.join(METRICS)}")
    y0, y1 = _year(year_from, "year_from"), _year(year_to, "year_to")
    if y0 is not None and y1 is not None and y0 > y1:
        raise MonitorError(400, "bad_param", "year_from is after year_to")
    if ufs is None:
        code = _check_area(cur, rel, level, code)

    bbu = _published(cur, rel, "biomass_by_unit")
    if not bbu:
        if metric == "residue":
            raise _not_in_release("residue")
        if level in ("brazil", "region"):
            raise _not_in_release("Brazil totals" if level == "brazil" else "region totals")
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
    aggregation = "none" if level == "municipality" else "sum_of_municipal"

    def bbu_series(source: str, rule: str, label_key: str) -> dict:
        extra = (yr_sql, yr_params)
        if ufs is not None:
            rows = _region_rows(cur, rel, ufs, crop, metric, source, extra)
        else:
            rows = _bbu_rows(cur, rel, level, crop, metric, source, code=code, extra=extra)
        return _bbu_series(rows, source, rule, label_key, prelim, aggregation, metric == "residue")

    if metric == "residue":
        # PAM residue only: MapBiomas residue is a modelled value.
        pam = bbu_series("pam", "production_x_residue_ratio", "declared")
        if not pam["points"]:
            any_row = _bbu_any(cur, rel, crop, "residue")
            if any_row is None:
                pam["unavailable"] = "no_residue_ratio"
            else:
                pam["residue_basis"] = any_row["residue_basis"]
        out["series"] = [pam]
        return out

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
            "aggregation": "none",
            "points": _points(rows, "a_obs_ha", prelim, False),
        }
        dec = {
            "source": "pam",
            "rule": "pam_declared",
            "label_key": "declared",
            "aggregation": "none",
            "points": _points(rows, "a_dec_ha", prelim, True, "dec_flag"),
        }
        out["harvested"] = {
            "source": "pam",
            "rule": "pam_declared",
            "points": _points(rows, "a_harv_ha", prelim, True, "harv_flag"),
        }
    elif metric == "production" and level == "municipality":
        # PAM production keeps v_crop_area: bbp's compact biomass_by_unit
        # drops zeros, and only v_crop_area carries the SIDRA flags.
        cur.execute(
            f"SELECT year, prod_t, {_FLAG_SQL} {frm} AND crop = %s AND geocode = %s"
            f"{yr_sql} ORDER BY year",
            params + [crop, int(code)] + yr_params,
        )
        dec = {
            "source": "pam",
            "rule": "pam_declared",
            "label_key": "declared",
            "aggregation": "none",
            "points": _points(cur.fetchall(), "prod_t", prelim, True, "prod_flag"),
        }
        if bbu:
            obs = bbu_series("mapbiomas", "obs_area_x_dec_yield", "obs_area_x_yield")
        else:
            # Before biomass_by_unit this came from v_n1_municipal, which the
            # Monitor no longer reads.
            obs = {
                "source": "mapbiomas",
                "rule": "obs_area_x_dec_yield",
                "label_key": "obs_area_x_yield",
                "points": [],
                "unavailable": "not_in_release",
            }
    elif bbu:  # area or production at uf, region, rgint or brazil
        obs_rule = "mapbiomas_zonal_sum" if metric == "area" else "obs_area_x_dec_yield"
        obs_label = "observed" if metric == "area" else "obs_area_x_yield"
        obs = bbu_series("mapbiomas", obs_rule, obs_label)
        dec = bbu_series("pam", "pam_declared", "declared")
    else:  # area at uf or rgint, release without biomass_by_unit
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

    if not has_observed:
        obs["points"] = []
        obs["unavailable"] = "no_class"
    out["series"] = [obs, dec]

    # bbp computes no ratio for Brazil as a whole or a region, so it stays null there.
    if metric == "area" and level not in ("brazil", "region"):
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

    def emit(metric, source, rule, unit, points, aggregation=None, basis=None):
        for p in points:
            w.writerow(
                base
                + [metric, source, rule, payload["spatial_unit"], unit, p["year"]]
                + [_cell(p["value"]), _cell(p.get("min")), _cell(p.get("max"))]
                + [str(bool(p.get("preliminary"))).lower(), p.get("flag") or ""]
                + [aggregation or "", basis or ""]
            )

    for s in payload["series"]:
        emit(
            payload["metric"],
            s["source"],
            s["rule"],
            payload["unit"],
            s["points"],
            s.get("aggregation"),
            s.get("residue_basis"),
        )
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


def _checks_from_table(cur, rel: dict) -> tuple[list[dict], list[dict]]:
    """Stages (one per stage and group) and findings (failed checks) from bbp's `checks`.

    A row's `severity` is the level the check has when it fails, so a passing
    check counts as a pass whatever its severity. A failed `info` check is a
    note: neither an error nor a warning, and not a finding.
    """
    frm, params = _from(cur, rel, "checks")
    cur.execute(
        f'SELECT stage, "group", name, passed, severity, detail {frm} ORDER BY stage, name',
        params,
    )
    counts: dict[tuple[str, str], dict] = {}
    findings = []
    for r in cur.fetchall():
        c = counts.setdefault(
            (r["stage"], r["group"]),
            {"stage": r["stage"], "group": r["group"], "pass": 0, "warn": 0, "error": 0},
        )
        if r["passed"]:
            c["pass"] += 1
            continue
        if r["severity"] == "info":
            continue
        c["warn" if r["severity"] == "warn" else "error"] += 1
        findings.append(
            {
                "stage": r["stage"],
                "name": r["name"],
                "severity": r["severity"],
                "detail": r["detail"],
            }
        )
    order = {g: i for i, g in enumerate(GROUP_ORDER)}
    stages = sorted(
        counts.values(),
        key=lambda c: (order.get(c["group"], len(order)), c["stage"] != c["group"], c["stage"]),
    )
    rank = {c["stage"]: i for i, c in enumerate(stages)}
    findings.sort(key=lambda f: (rank.get(f["stage"], len(rank)), f["name"]))
    return stages, findings


def get_checks(cur, release: str | None) -> dict:
    rel = resolve_release(cur, release)
    # The manifest is read here only: every other route skips the JSONB.
    cur.execute("SELECT manifest FROM bbp.release WHERE release_id = %s", (rel["release_id"],))
    row = cur.fetchone()
    manifest = (row or {}).get("manifest") or {}
    inputs = [
        {"path": path, "sha256": (meta or {}).get("sha256"), "bytes": (meta or {}).get("bytes")}
        for path, meta in sorted((manifest.get("inputs") or {}).items())
    ]
    if _published(cur, rel, "checks"):
        stages, findings = _checks_from_table(cur, rel)
        return _checks_payload(rel, inputs, stages, findings)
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
    return _checks_payload(rel, inputs, stages, findings)


def _checks_payload(rel: dict, inputs: list, stages: list, findings: list) -> dict:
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
# Outlines come from public.monitor_unit_geometry (migration 045) when it is
# built: the full IBGE mesh simplified once by mapshaper with shared borders,
# rgint and uf dissolved from it (scripts/build_monitor_geometry.py). Nothing
# is simplified or dissolved per request, and neighbours meet on one line.
# Built at 700 m (Lucas, 2026-12-10), served at 3 decimals (~110 m): about 1.4 MB
# gzipped for the municipalities. Shared vertices round the same on both
# sides, so neighbours still meet.
BUILT_DECIMALS = 3
# Fallback while that table is absent (CI, cp2b_bbp_d) or empty: bbp's 0.004
# deg outlines simplified again per feature to 0.008 deg (~900 m) with 3
# decimals (~110 m), and rgint and uf dissolved per request. Per-feature
# simplifying opens gaps between neighbours, which the built table removes.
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


def _built_geometry(cur, level: str) -> bool:
    """True when monitor_unit_geometry exists, the API may read it, and it has the level.

    Two statements: Postgres resolves every relation of a statement before
    running it, so no CASE can shield a query on a table that is not there.
    The first is NULL for a missing table (to_regclass) and false when this
    role has no SELECT on it, which would otherwise answer InsufficientPrivilege.
    """
    cur.execute(
        "SELECT has_table_privilege(to_regclass('public.monitor_unit_geometry'), 'SELECT') AS t"
    )
    found = cur.fetchone()
    if not (found and found["t"]):
        return False
    cur.execute(
        "SELECT EXISTS (SELECT 1 FROM public.monitor_unit_geometry WHERE level = %s) AS ok",
        (level,),
    )
    row = cur.fetchone()
    return bool(row and row["ok"])


def _release_outlines(cur) -> bool:
    """True when bbp.municipality_geom exists and the API may read it (see _built_geometry).

    `bbp load` writes it only with --with-geometry.
    """
    cur.execute("SELECT has_table_privilege(to_regclass('bbp.municipality_geom'), 'SELECT') AS t")
    found = cur.fetchone()
    return bool(found and found["t"])


def _built_geometry_sql(level: str, frm: str) -> tuple[str, tuple[str, ...]]:
    """The query on the built outlines, joined to the release's codes and names."""
    geojson = "ST_AsGeoJSON(m.geom, %s, 0)::json AS geometry"
    if level == "municipality":
        return (
            "SELECT a.geocode::text AS code, a.name, a.uf, a.cd_rgint::text AS rgint, "
            f"{geojson} FROM (SELECT * {frm}) a JOIN public.monitor_unit_geometry m "
            "ON m.level = 'municipality' AND m.code = a.geocode::text ORDER BY a.geocode"
        ), ("code", "name", "uf", "rgint")
    if level == "rgint":
        return (
            f"SELECT a.code, a.name, a.uf, {geojson} FROM (SELECT cd_rgint::text AS code, "
            f"MIN(nm_rgint) AS name, MIN(uf) AS uf {frm} GROUP BY cd_rgint) a "
            "JOIN public.monitor_unit_geometry m ON m.level = 'rgint' AND m.code = a.code "
            "ORDER BY a.code"
        ), ("code", "name", "uf")
    return (
        f"SELECT a.code, a.cd_uf, {geojson} FROM (SELECT uf AS code, MIN(cd_uf)::text AS cd_uf "
        f"{frm} GROUP BY uf) a JOIN public.monitor_unit_geometry m "
        "ON m.level = 'uf' AND m.code = a.cd_uf ORDER BY a.code"
    ), ("code", "cd_uf")


def get_geometry(cur, release: str | None, level: str | None, kind: str | None = None) -> dict:
    """Outlines in EPSG:4674 lon/lat.

    From public.monitor_unit_geometry when it is built (shared borders, nothing
    simplified per request, BUILT_DECIMALS); otherwise from bbp.municipality_geom
    (IBGE codes) simplified per feature, with rgint and uf dissolved from it
    (GEOJSON_DECIMALS). Either way the units are the release's municipality
    attributes, joined on their codes.
    kind=point (municipality only) gives one point per municipality,
    ST_PointOnSurface of bbp's outline (or of the built one in a database
    loaded without bbp's), so it always falls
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
        g = "g"
        if not _release_outlines(cur) and _built_geometry(cur, level):
            g = "m"
            join = (
                f"FROM (SELECT * {frm}) a JOIN public.monitor_unit_geometry m "
                "ON m.level = 'municipality' AND m.code = a.geocode::text"
            )
        sql = (
            "SELECT a.geocode::text AS code, a.name, a.uf, a.cd_rgint::text AS rgint, "
            f"ST_AsGeoJSON(ST_PointOnSurface({g}.geom), %s, 0)::json "
            f"AS geometry {join} ORDER BY a.geocode"
        )
        props = ("code", "name", "uf", "rgint")
        params = [POINT_DECIMALS] + params
    elif _built_geometry(cur, level):
        sql, props = _built_geometry_sql(level, frm)
        params = [BUILT_DECIMALS] + params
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
    """(rule, rows of {code, value}) from v_crop_area and v_unit_ratios.

    Used for area at municipality level and the ratio always, and for every
    request of a release without biomass_by_unit.
    """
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
    # MapBiomas production came from v_n1_municipal before biomass_by_unit;
    # the Monitor no longer reads it, so an older release has none.
    return "obs_area_x_dec_yield", []


# source_coverage keys behind each map request. A request needs every key to
# have a value in a year for that year to be its default. Counts come from
# source_coverage only where one key is exactly the request.
def _coverage_keys(metric: str, source: str) -> list[str]:
    if metric == "area":
        return {
            "mapbiomas": ["mapbiomas_area"],
            "pam": ["pam_planted"],
            "ratio": ["mapbiomas_area", "pam_planted"],
        }[source]
    if metric == "production":
        return ["pam_production"] if source == "pam" else ["mapbiomas_area", "pam_production"]
    return ["residue"]  # PAM residue


_COUNT_KEY = {
    ("area", "mapbiomas"): "mapbiomas_area",
    ("area", "pam"): "pam_planted",
    ("production", "pam"): "pam_production",
    ("residue", "pam"): "residue",
}


def _coverage_year(cur, rel, level, crop, keys, prelim) -> int | None:
    """The last non-preliminary year in which every key has a unit with a value."""
    frm, params = _from(cur, rel, "source_coverage")
    cur.execute(
        f"SELECT year::int AS year {frm} AND scale = %s AND crop = %s "
        "AND source_key = ANY(%s) GROUP BY year "
        "HAVING COUNT(*) FILTER (WHERE units_with_value > 0) = %s ORDER BY 1",
        params + [level, crop, keys, len(keys)],
    )
    years = [r["year"] for r in cur.fetchall() if r["year"] not in prelim]
    return years[-1] if years else None


def _coverage_counts(cur, rel, level, crop, key, y) -> dict | None:
    frm, params = _from(cur, rel, "source_coverage")
    cur.execute(
        f"SELECT units_with_value, units_total {frm} AND scale = %s AND crop = %s "
        "AND source_key = %s AND year = %s",
        params + [level, crop, key, y],
    )
    row = cur.fetchone()
    if row is None:
        return None
    return {"with_value": int(row["units_with_value"]), "total": int(row["units_total"])}


def _bbp_breaks(cur, rel, level, crop, metric, source, y) -> tuple[list | None, str, str]:
    """(breaks, classing, breaks_source) from bbp's map_breaks.

    NULL edges mean bbp found fewer than 5 positive units: no classes, and the
    API does not make its own.
    """
    frm, params = _from(cur, rel, "map_breaks")
    cur.execute(
        f"SELECT edge_1, edge_2, edge_3, edge_4, classing {frm} AND scale = %s AND year = %s "
        "AND crop = %s AND metric = %s AND source = %s LIMIT 1",
        params + [level, y, crop, metric, source],
    )
    row = cur.fetchone()
    if row is None:
        if source == "ratio":
            return list(RATIO_BREAKS), "fixed", "fixed"
        return None, "quantile", "bbp"
    breaks = (
        [row["edge_1"], row["edge_2"], row["edge_3"], row["edge_4"]]
        if row["edge_1"] is not None
        else None
    )
    classing = row["classing"]
    return breaks, classing, "fixed" if classing == "fixed" else "bbp"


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
    if metric == "residue" and source == "mapbiomas":
        # MapBiomas residue is a modelled value: residue is mapped from PAM only.
        raise MonitorError(400, "bad_param", "residue is mapped from PAM only (source=pam)")

    bbu = _published(cur, rel, "biomass_by_unit")
    if not bbu:
        if metric == "residue":
            raise _not_in_release("residue")
        if metric == "production" and level != "municipality":
            raise _not_in_release(f"production at {level} level")

    prelim = set(_preliminary_years(cur, rel))
    frm, params = _from(cur, rel, "crop_area")
    cur.execute(f"SELECT 1 {frm} AND crop = %s AND a_obs_ha IS NOT NULL LIMIT 1", params + [crop])
    has_observed = cur.fetchone() is not None
    needs_observed = source in ("mapbiomas", "ratio")
    no_class = needs_observed and not has_observed
    coverage = _published(cur, rel, "source_coverage")
    if y is None and coverage and not no_class:
        y = _coverage_year(cur, rel, level, crop, _coverage_keys(metric, source), prelim)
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
    aggregation: str | None = None
    residue_basis: str | None = None
    # v_crop_area keeps the zeros bbp's compact biomass_by_unit drops: municipality area and
    # PAM production stay on it, as in /timeseries, so a reported 0 is 0 on both.
    from_crop_area = source == "ratio" or (
        level == "municipality"
        and (metric == "area" or (metric == "production" and source == "pam"))
    )
    if no_class:
        if source == "ratio":
            rule = "obs_over_dec"
        elif metric == "production":
            rule = "obs_area_x_dec_yield"
        elif level == "municipality" or bbu:
            rule = "mapbiomas_zonal_sum"
        else:
            rule = "sum_of_amc"
        rows, unavailable = [], "no_class"
    elif bbu and not from_crop_area:
        rows = _bbu_rows(cur, rel, level, crop, metric, source, year=y)
        first = rows[0] if rows else {}
        default_rule = {
            ("area", "mapbiomas"): "mapbiomas_zonal_sum",
            ("production", "mapbiomas"): "obs_area_x_dec_yield",
            ("residue", "pam"): "production_x_residue_ratio",
        }.get((metric, source), "pam_declared")
        rule = first.get("rule") or default_rule
        aggregation = first.get("aggregation") or (
            "none" if level == "municipality" else "sum_of_municipal"
        )
        if metric == "residue":
            residue_basis = first.get("residue_basis")
            if not rows:
                any_row = _bbu_any(cur, rel, crop, "residue")
                if any_row is None:
                    unavailable = "no_residue_ratio"
                else:
                    residue_basis = any_row["residue_basis"]
    else:
        rule, rows = _map_rows(cur, rel, crop, metric, source, level, y)
        if not rows and metric == "production" and source == "mapbiomas":
            unavailable = "not_in_release"
    # Every map but the ratio says how its values were aggregated; the sum_of_amc
    # fallback (upper levels of a release without biomass_by_unit) says it in its rule.
    if aggregation is None and source != "ratio" and (bbu or level == "municipality"):
        aggregation = "none" if level == "municipality" else "sum_of_municipal"

    # bbp drops rows whose values are all zero or null, so a unit with no row
    # is null here ("zero or not reported"), never a made-up 0.
    found = {r["code"]: r["value"] for r in rows}
    values = {code: found.get(code) for code in _map_codes(cur, rel, level)}
    vals = list(values.values())
    # A row is kept when any of its columns is non-zero, so a 0 appears only
    # where the other source was not 0: counting it would make one source's
    # count depend on the other. Units with a positive value are counted; a
    # ratio counts whenever it is there (0 means nothing observed).
    counts = None
    count_key = _COUNT_KEY.get((metric, source))
    if coverage and count_key and not unavailable:
        counts = _coverage_counts(cur, rel, level, crop, count_key, y)
    if counts is None:
        counts = {
            "with_value": sum(v is not None and (source == "ratio" or v > 0) for v in vals),
            "total": len(vals),
        }

    if unavailable == "no_class" and source == "ratio":
        breaks, classing, breaks_source = list(RATIO_BREAKS), "fixed", "fixed"
    elif unavailable:
        bbp_breaks = _published(cur, rel, "map_breaks")
        breaks, classing, breaks_source = None, "quantile", "bbp" if bbp_breaks else "api_interim"
    elif _published(cur, rel, "map_breaks"):
        breaks, classing, breaks_source = _bbp_breaks(cur, rel, level, crop, metric, source, y)
    elif source == "ratio":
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
        "unit": (
            "1" if source == "ratio" else {"area": "ha", "production": "t", "residue": "t"}[metric]
        ),
        "rule": rule,
        "spatial_unit": level,
        "preliminary": source != "mapbiomas" and y in prelim,
        "values": values,
        "counts": counts,
        "breaks": breaks,
        "classing": classing,
        "breaks_source": breaks_source,
    }
    if aggregation:
        out["aggregation"] = aggregation
    if metric == "residue":
        out["residue_basis"] = residue_basis
    if unavailable:
        out["unavailable"] = unavailable
    return out
