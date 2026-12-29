"""Municipal crop areas of the current bbp release, as OGC API Features.

One collection per crop; one feature per municipality and year, with the area
by satellite (MapBiomas), the area declared to IBGE (PAM) and bbp's ratio of
the two. Values are served as bbp has them: nothing is computed or filled in.

What this module knows is the data and the query. Links, media types and
status codes are in app/api/v1/endpoints/ogc.py. Docs: docs/OGC_API_FEATURES.md.
"""

from __future__ import annotations

import math
import re
import threading
import time
from datetime import datetime, timezone
from typing import Any, Mapping, NamedTuple, Optional

from app.services.monitor_service import (
    BUILT_DECIMALS,
    CROPS,
    GEOJSON_DECIMALS,
    MUNICIPALITY_SIMPLIFY,
    _built_geometry,
    _from,
)

DEFAULT_LIMIT = 100
# About 1 MB with the outlines. A larger page would hold a connection the Monitor needs.
MAX_LIMIT = 1_000
# Past any row there is; larger numbers would only overflow in Postgres.
MAX_OFFSET = 100_000_000
ITEM_PARAMS = ("bbox", "datetime", "limit", "offset", "year", "uf")
UFS = tuple(
    "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()
)
SUMMARY_TTL = 900

_FEATURE_ID = re.compile(r"(\d{7})-(\d{4})", re.ASCII)
_DATE_TIME = re.compile(
    r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})", re.ASCII | re.IGNORECASE
)


class BadParameter(ValueError):
    """A query parameter the standard answers with 400."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class ItemsQuery(NamedTuple):
    limit: int = DEFAULT_LIMIT
    offset: int = 0
    # One box, or two when the one asked for crosses the antimeridian.
    boxes: tuple[tuple[float, float, float, float], ...] = ()
    year_from: Optional[int] = None
    year_to: Optional[int] = None
    uf: Optional[str] = None


def _integer(name: str, text: str, low: int, high: int) -> int:
    if not re.fullmatch(r"-?\d{1,18}", text, re.ASCII) or not low <= int(text) <= high:
        raise BadParameter(f"{name} must be an integer from {low} to {high}")
    return int(text)


def _bbox(text: str) -> tuple[tuple[float, float, float, float], ...]:
    try:
        n = [float(part) for part in text.split(",")]
    except ValueError:
        n = []
    if len(n) not in (4, 6) or not all(math.isfinite(v) for v in n):
        raise BadParameter("bbox must be 4 or 6 numbers separated by commas")
    if len(n) == 6:  # with heights, which these features do not have
        n = [n[0], n[1], n[3], n[4]]
    west, south, east, north = n
    if south > north:
        raise BadParameter("bbox: the southern edge is north of the northern one")
    if min(west, east) < -180 or max(west, east) > 180 or south < -90 or north > 90:
        raise BadParameter("bbox must be in degrees, longitude first (CRS84)")
    if west > east:
        return ((west, south, 180.0, north), (-180.0, south, east, north))
    return ((west, south, east, north),)


def _instant(text: str) -> datetime:
    if _DATE_TIME.fullmatch(text):
        try:
            # Python 3.10 reads neither "Z" nor every length of fraction; only the year matters.
            whole = re.sub(r"\.\d+", "", text.upper()).replace("Z", "+00:00")
            return datetime.fromisoformat(whole).astimezone(timezone.utc)
        except (ValueError, OverflowError):
            pass
    raise BadParameter(
        "datetime must be an RFC 3339 date-time (2024-01-01T00:00:00Z) or an interval "
        "of two, open on one side with '..'"
    )


def _datetime(text: str) -> tuple[Optional[int], Optional[int]]:
    """The years a datetime touches: a feature lasts from 1 January to 31 December, UTC."""
    start, slash, end = text.partition("/")
    if not slash:
        year = _instant(start).year
        return year, year
    first = None if start in ("", "..") else _instant(start)
    last = None if end in ("", "..") else _instant(end)
    if first is None and last is None:
        raise BadParameter("datetime: an interval needs a start or an end")
    if first and last and first > last:
        raise BadParameter("datetime: the interval ends before it starts")
    return first.year if first else None, last.year if last else None


def parse_items_query(params: Mapping[str, str]) -> ItemsQuery:
    """The items query, or BadParameter. Names are checked by the endpoint."""
    q: dict[str, Any] = {}
    if "limit" in params:
        # Over the maximum is not an error in the standard: the server gives what it can.
        q["limit"] = min(_integer("limit", params["limit"], 1, 10**18), MAX_LIMIT)
    if "offset" in params:
        q["offset"] = _integer("offset", params["offset"], 0, MAX_OFFSET)
    if "bbox" in params:
        q["boxes"] = _bbox(params["bbox"])
    if "datetime" in params:
        q["year_from"], q["year_to"] = _datetime(params["datetime"])
    if "year" in params:
        year = _integer("year", params["year"], 1, 9999)
        q["year_from"] = max(year, q.get("year_from") or year)
        q["year_to"] = min(year, q.get("year_to") or year)
    if "uf" in params:
        if params["uf"] not in UFS:
            raise BadParameter("uf must be the two capital letters of a state, such as SP")
        q["uf"] = params["uf"]
    return ItemsQuery(**q)


# --------------------------------------------------------------------------
# Data
# --------------------------------------------------------------------------

_summaries: dict[int, tuple[float, dict]] = {}
_lock = threading.Lock()


def clear_summary() -> None:
    with _lock:
        _summaries.clear()


def summary(cur, rel: dict) -> dict:
    """The release's crops with their first and last year, and the extent of its municipalities."""
    now = time.monotonic()
    with _lock:
        kept = _summaries.get(rel["release_id"])
    if kept and kept[0] > now:
        return kept[1]
    frm, params = _from(cur, rel, "crop_area")
    cur.execute(
        f"SELECT crop, MIN(year)::int AS first, MAX(year)::int AS last {frm} GROUP BY crop", params
    )
    years = {r["crop"]: [r["first"], r["last"]] for r in cur.fetchall()}
    outlines = _outlines(cur)[0]
    cur.execute(
        "SELECT ST_XMin(e) AS w, ST_YMin(e) AS s, ST_XMax(e) AS e, ST_YMax(e) AS n "
        f"FROM (SELECT ST_Extent(geom) AS e FROM ({outlines}) o) x"
    )
    box = cur.fetchone()
    out = {
        "crops": {crop: years[crop] for crop in CROPS if crop in years},
        # None where no outlines are loaded: the values are served without them.
        "bbox": None if box["w"] is None else [box["w"], box["s"], box["e"], box["n"]],
    }
    with _lock:
        _summaries[rel["release_id"]] = (now + SUMMARY_TTL, out)
    return out


def _outlines(cur) -> tuple[str, str, list]:
    """(outlines by geocode, the expression that writes one, its parameters)."""
    if _built_geometry(cur, "municipality"):  # shared borders, simplified once
        return (
            "SELECT code::int AS geocode, geom FROM public.monitor_unit_geometry "
            "WHERE level = 'municipality'",
            "g.geom",
            [BUILT_DECIMALS],
        )
    # A release loaded without its geometry may not have the table.
    cur.execute("SELECT to_regclass('bbp.municipality_geom') AS t")
    loaded = cur.fetchone()["t"] is not None
    return (
        (
            "SELECT geocode, geom FROM bbp.municipality_geom"
            if loaded
            else "SELECT NULL::int AS geocode, NULL::geometry(Geometry, 4674) AS geom WHERE FALSE"
        ),
        "ST_SimplifyPreserveTopology(g.geom, %s)",
        [MUNICIPALITY_SIMPLIFY, GEOJSON_DECIMALS],
    )


def _filter(cur, rel: dict, crop: str, q: ItemsQuery) -> tuple[str, list]:
    """`FROM the crop's rows WHERE ...` and its parameters.

    A place filter picks geocodes first, so no outline is joined to a crop's
    200 thousand rows. Every value goes in as a parameter.
    """
    areas, params = _from(cur, rel, "crop_area")
    places, place_params = _from(cur, rel, "municipality_attributes")
    sql = f"{areas} AND crop = %s AND geocode IN (SELECT geocode {places}"
    params = params + [crop] + place_params
    if q.uf:
        sql += " AND uf = %s"
        params.append(q.uf)
    sql += ")"
    if q.year_from is not None:
        sql += " AND year >= %s"
        params.append(q.year_from)
    if q.year_to is not None:
        sql += " AND year <= %s"
        params.append(q.year_to)
    if q.boxes:
        outlines = _outlines(cur)[0]
        hit = "ST_Intersects(b.geom, ST_MakeEnvelope(%s, %s, %s, %s, 4674))"
        hits = " OR ".join([hit] * len(q.boxes))
        sql += f" AND geocode IN (SELECT b.geocode FROM ({outlines}) b WHERE {hits})"
        params += [edge for box in q.boxes for edge in box]
    return sql, params


def _rows(cur, rel: dict, crop: str, page: str, page_params: list) -> list[dict]:
    """A page's rows with their names, ratios and outlines, newest year first."""
    places, place_params = _from(cur, rel, "municipality_attributes")
    outlines, shape, shape_params = _outlines(cur)
    cur.execute(
        f"""
        WITH page AS MATERIALIZED (
            SELECT geocode, crop, year::int AS year, a_obs_ha, a_dec_ha, dec_preliminary,
                   to_jsonb(t) ->> 'dec_flag' AS dec_flag {page}
        )
        SELECT p.geocode::text AS code, p.crop, p.year, p.a_obs_ha, p.a_dec_ha,
               p.dec_preliminary, p.dec_flag, a.name, a.uf,
               ST_AsGeoJSON(ST_ForcePolygonCCW({shape}), %s, 0)::json AS geometry
        FROM page p
        JOIN (SELECT geocode, name, uf {places}) a ON a.geocode = p.geocode
        LEFT JOIN ({outlines}) g ON g.geocode = p.geocode
        ORDER BY p.year DESC, p.geocode
        """,
        page_params + shape_params + place_params,
    )
    rows = [dict(r) for r in cur.fetchall()]
    if not rows:
        return []
    # Apart from the page: joined to it, Postgres can choose to scan the ratios once per row.
    years = {r["year"] for r in rows}
    ratios, params = _from(cur, rel, "unit_ratios")
    cur.execute(
        f"SELECT unit, year::int AS year, ratio {ratios} AND scale = 'municipality' "
        "AND crop = %s AND year = ANY(%s) AND unit = ANY(%s)",
        params + [crop, sorted(years), sorted({r["code"] for r in rows})],
    )
    ratio = {(r["unit"], r["year"]): r["ratio"] for r in cur.fetchall()}
    for r in rows:
        r["ratio"] = ratio.get((r["code"], r["year"]))
    return rows


def _feature(r: dict) -> dict:
    return {
        "type": "Feature",
        "id": f"{r['code']}-{r['year']}",
        "geometry": r["geometry"],
        "properties": {
            "municipality_code": r["code"],
            "municipality_name": r["name"],
            "uf": r["uf"],
            "crop": r["crop"],
            "year": r["year"],
            "area_satellite_ha": r["a_obs_ha"],
            "area_ibge_ha": r["a_dec_ha"],
            "area_ibge_flag": r["dec_flag"],
            "area_ibge_preliminary": bool(r["dec_preliminary"]),
            "ratio_satellite_to_ibge": r["ratio"],
        },
    }


def get_items(cur, rel: dict, crop: str, q: ItemsQuery) -> tuple[list[dict], int]:
    """(the page's features, how many match in all), newest year first."""
    found, params = _filter(cur, rel, crop, q)
    cur.execute(f"SELECT COUNT(*) AS n {found}", params)
    matched = cur.fetchone()["n"]
    if q.offset >= matched:
        return [], matched
    page = f"{found} ORDER BY year DESC, geocode LIMIT %s OFFSET %s"
    rows = _rows(cur, rel, crop, page, params + [q.limit, q.offset])
    return [_feature(r) for r in rows], matched


def get_item(cur, rel: dict, crop: str, feature_id: str) -> Optional[dict]:
    asked = _FEATURE_ID.fullmatch(feature_id)
    if not asked:
        return None
    code, year = map(int, asked.groups())
    found, params = _filter(cur, rel, crop, ItemsQuery(year_from=year, year_to=year))
    rows = _rows(cur, rel, crop, f"{found} AND geocode = %s", params + [code])
    return _feature(rows[0]) if rows else None
