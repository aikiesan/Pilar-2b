"""The municipality profile payload (`GET /municipalities/{ibge}/profile`).

Spec: docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md, section 2.
Everything the profile page needs that `/metrics` and `/context` do not bring:
place, people, land and production. Absent is null, never 0; an empty section
is None and its `available` flag false.

Each section has a pure shaper (rows → dict) and a thin loader (cursor → rows).
Nothing here depends on SP/MG: any of the 5,571 municipalities answers.
"""

from __future__ import annotations

from typing import Callable

from app.services.profile_map import (
    MAP_H,
    MAP_W,
    Feature,
    Proj,
    frame_from_bbox,
    place_labels,
    scale_bar,
)
from app.services.profile_place import CAPITAL_BY_UF, capital_of, reference_city

PYRAMID_GROUPS: tuple[str, ...] = tuple(f"{a}-{a + 4}" for a in range(0, 80, 5)) + ("80+",)
LAND_GROUPS: tuple[str, ...] = (
    "forest", "pasture", "cane", "soy", "crops", "silviculture", "mosaic", "urban", "other",
)  # fmt: skip
HERD_VARIABLES: tuple[str, ...] = ("bovino", "galinaceos_total", "suino_total")
TOP_CROPS = 6
# PAM serves coffee as a total and again by variety: the varieties are parts of
# the total, so ranking them beside it would count the same tonnes twice.
PAM_PARTS = frozenset({"pam_cafe_em_grao_arabica", "pam_cafe_em_grao_canephora"})
CENSUS_YEAR = 2022

_HISTORY_SOURCE = "ibge_censo_historico"
_PYRAMID_SOURCE = "ibge_censo_idade"


def _int(value) -> int | None:
    return None if value is None else int(round(float(value)))


def _pyramid_variable(group: str, sex: str) -> str:
    # Same naming as ingest/sources/ibge_censo_idade (h = homens, m = mulheres)
    return "pop_" + group.replace("-", "_").replace("+", "mais") + "_" + sex


# ---------- neighbours (shared with /context) ----------

# Borders in the simplified polygons can leave slivers: two municipalities that
# share a boundary may sit a few metres apart. ~50 m in degrees (SRID 4326).
_NEIGHBOUR_TOLERANCE_DEG = 0.0005


# Compared in pieces of at most 256 vertices (ST_Subdivide), not whole outlines.
# Whole, ST_DWithin compares every segment of one outline against every segment
# of the other whenever two bounding boxes touch but the outlines do not: Unaí/MG
# (13,732 vertices) against a candidate of ~100k took 30.5 s on production and
# hit the 30 s statement_timeout. In pieces, only pieces whose boxes come within
# the tolerance are compared: 1.4 s for Unaí, 0.43 s for Campinas (2.7 s before).
# Two outlines are within the tolerance exactly when some piece of each is, so
# the neighbours are the same; checked on production for both, 19/11/2026.
_SUBDIVIDE_MAX_VERTICES = 256

_NEIGHBOURS_SQL = """
    WITH target AS (
        SELECT geometry AS g FROM municipalities
        WHERE ibge_code = %(code)s AND geometry IS NOT NULL
    ),
    target_pieces AS (
        SELECT ST_Subdivide(g, %(max_vertices)s) AS p FROM target
    ),
    candidate_pieces AS (
        SELECT n.ibge_code, n.municipality_name,
               ST_Subdivide(n.geometry, %(max_vertices)s) AS p
        FROM municipalities n, target
        WHERE n.ibge_code <> %(code)s
          AND n.geometry IS NOT NULL
          AND n.geometry && ST_Expand(target.g, %(tol)s)
    )
    SELECT DISTINCT c.ibge_code, c.municipality_name
    FROM candidate_pieces c
    JOIN target_pieces t
      ON c.p && ST_Expand(t.p, %(tol)s)
     AND ST_DWithin(c.p, t.p, %(tol)s)
    ORDER BY c.municipality_name
"""


def _float_or_none(value) -> float | None:
    return None if value is None else float(value)


# ---------- people ----------


def shape_people(base: dict, series_rows: list[dict], state_density: float | None) -> dict | None:
    history = sorted(
        (int(r["year"]), _int(r["value"]))
        for r in series_rows
        if r["source_id"] == _HISTORY_SOURCE and r["value"] is not None
    )
    pop = dict(history).get(CENSUS_YEAR)
    if pop is None:
        return None
    ages = {
        r["variable"]: _int(r["value"]) for r in series_rows if r["source_id"] == _PYRAMID_SOURCE
    }
    pyramid = [
        {
            "age": g,
            "m": ages.get(_pyramid_variable(g, "h")),
            "f": ages.get(_pyramid_variable(g, "m")),
        }
        for g in PYRAMID_GROUPS
    ]
    if all(p["m"] is None and p["f"] is None for p in pyramid):
        pyramid = None
    area = base.get("area_km2")
    gdp = base.get("gdp_per_capita")
    return {
        "population_2022": pop,
        "urban": _int(base.get("urban_population")),
        "rural": _int(base.get("rural_population")),
        "pyramid": pyramid,
        "history": [{"year": y, "pop": v} for y, v in history],
        "gdp_per_capita": (
            {"value": _int(gdp), "year": _int(base.get("gdp_year"))} if gdp is not None else None
        ),
        "density": round(pop / float(area), 2) if area else None,
        "state_density": _int(state_density),
    }


_PEOPLE_BASE_SQL = """
    SELECT urban_population, rural_population, gdp_per_capita, gdp_year, area_km2
    FROM municipalities WHERE ibge_code = %s
"""
_PEOPLE_SERIES_SQL = """
    SELECT source_id, variable, year, value FROM municipality_timeseries
    WHERE ibge_code = %s AND source_id IN ('ibge_censo_idade', 'ibge_censo_historico')
"""
_STATE_DENSITY_SQL = """
    SELECT SUM(t.value) / NULLIF(SUM(m.area_km2), 0) AS density
    FROM municipalities m
    JOIN municipality_timeseries t
      ON t.ibge_code = m.ibge_code AND t.source_id = 'ibge_censo_historico' AND t.year = 2022
    WHERE m.uf = %s
"""

# Per process, per UF. Only real values are kept, so a load after start-up is
# picked up on the next request instead of a cached None.
_STATE_DENSITY_CACHE: dict[str, float] = {}


def _state_density(cur, uf: str) -> float | None:
    if uf in _STATE_DENSITY_CACHE:
        return _STATE_DENSITY_CACHE[uf]
    cur.execute(_STATE_DENSITY_SQL, (uf,))
    row = cur.fetchone()
    value = row["density"] if row else None
    if value is None:
        return None
    _STATE_DENSITY_CACHE[uf] = float(value)
    return float(value)


def load_people(cur, ibge: str, uf: str) -> dict | None:
    cur.execute(_PEOPLE_BASE_SQL, (ibge,))
    base = cur.fetchone()
    if not base:
        return None
    cur.execute(_PEOPLE_SERIES_SQL, (ibge,))
    rows = cur.fetchall()
    if not rows:
        return None
    return shape_people(dict(base), rows, _state_density(cur, uf))


# ---------- land ----------


def shape_land(rows: list[dict]) -> dict | None:
    if not rows:
        return None
    years = sorted({int(r["year"]) for r in rows})
    index = {y: i for i, y in enumerate(years)}
    series = {g: [0.0] * len(years) for g in LAND_GROUPS}
    for r in rows:
        if r["group_key"] in series:
            series[r["group_key"]][index[int(r["year"])]] = round(float(r["area_ha"]), 1)
    return {"years": years, "series": series, "unit": "ha"}


_LAND_SQL = """
    SELECT year, group_key, area_ha FROM municipality_land_cover
    WHERE ibge_code = %s ORDER BY year
"""


def load_land(cur, ibge: str) -> dict | None:
    cur.execute(_LAND_SQL, (ibge,))
    return shape_land(cur.fetchall())


# ---------- production ----------


def shape_production(crop_rows: list[dict], herd_rows: list[dict]) -> dict | None:
    best: dict[str, float] = {}
    for r in crop_rows:
        if r["variable"] in PAM_PARTS:
            continue
        if r["value"] is not None and float(r["value"]) > 0:
            best[r["variable"]] = max(best.get(r["variable"], 0.0), float(r["value"]))
    crops = [{"key": k, "t": v} for k, v in sorted(best.items(), key=lambda kv: -kv[1])[:TOP_CROPS]]
    herds = {r["variable"]: _int(r["value"]) for r in herd_rows if r["value"] is not None}
    if not crops and not herds:
        return None
    return {
        "crops": crops,
        "crops_year": int(crop_rows[0]["year"]) if crops else None,
        "herds": dict(herds, year=int(herd_rows[0]["year"])) if herds else None,
    }


# PAM: only the `pam_*` variables in tonnes; `soybean_producao`, `corn_producao`
# and `citrus_producao` are aliases of the same numbers.
_CROPS_SQL = r"""
    WITH pam AS (
        SELECT variable, year, value FROM municipality_timeseries
        WHERE ibge_code = %s AND source_id LIKE 'pam\_%%' AND variable LIKE 'pam\_%%'
          AND unit = 't'
    )
    SELECT variable, year, value FROM pam
    WHERE year = (SELECT MAX(year) FROM pam)
"""
_HERDS_SQL = """
    WITH ppm AS (
        SELECT variable, year, value FROM municipality_timeseries
        WHERE ibge_code = %s AND source_id = 'ibge_ppm' AND variable = ANY(%s)
    )
    SELECT variable, year, value FROM ppm
    WHERE year = (SELECT MAX(year) FROM ppm)
"""


def load_production(cur, ibge: str) -> dict | None:
    cur.execute(_CROPS_SQL, (ibge,))
    crops = cur.fetchall()
    cur.execute(_HERDS_SQL, (ibge, list(HERD_VARIABLES)))
    herds = cur.fetchall()
    return shape_production(crops, herds)


# ---------- place: map and inset ----------

INSET_W, INSET_H, INSET_PAD = 220, 150, 6
# Simplification in screen pixels, after projection: the same tolerance at any
# zoom, so a huge municipality costs no more bytes than a small one.
# The municipality and its neighbours keep half-pixel detail and one decimal;
# the background municipalities (50 to 150 of them) get one pixel and whole
# pixels, which keeps the map under ~60 KB (spec) at the same look.
MAP_SIMPLIFY_PX = 0.5
MAP_NEIGHBOUR_SIMPLIFY_PX = 1.0
MAP_BACKGROUND_SIMPLIFY_PX = 2.0
STATE_UNION_GRID_PX = 0.5
INSET_SIMPLIFY_PX = 0.5
# Shapes are clipped a little beyond the viewport, so a neighbour that runs far
# off the frame does not send its whole outline.
_CLIP_MARGIN_PX = 10


def _in_viewport(x: float, y: float, w=MAP_W, h=MAP_H) -> bool:
    return 0 <= x <= w and 0 <= y <= h


def _pt(x: float, y: float) -> list[float]:
    return [round(x, 1), round(y, 1)]


def shape_map(
    proj: Proj,
    self_row: dict,
    polygon_rows: list[dict],
    neighbour_codes: set[str],
    state_rows: list[dict],
    seat_lnglat: tuple[float, float] | None,
    in_scope: Callable[[str], bool],
    nearest_city: dict | None = None,
) -> dict:
    """The hero map: projected paths, labels, points and scale bar.

    `seat_lnglat` is the reference city's coordinate (its centroid), drawn as
    a point only when it falls inside the viewport.
    """
    code = str(self_row["ibge_code"])
    me, neighbours, others, features = None, [], [], []
    for r in polygon_rows:
        rc = str(r["ibge_code"])
        kind = "self" if rc == code else "neighbour" if rc in neighbour_codes else "other"
        features.append(
            Feature(
                rc,
                r["municipality_name"],
                r["uf"],
                float(r["lx"]),
                float(r["ly"]),
                float(r["area"] or 0),
                kind,
                bw=_float_or_none(r.get("bw")),
                top=_float_or_none(r.get("top")),
                bottom=_float_or_none(r.get("bottom")),
                row_w=_float_or_none(r.get("row_w")),
            )
        )
        base = {"ibge_code": rc, "name": r["municipality_name"]}
        if kind == "self":
            me = dict(base, d=r["d"])
        elif kind == "neighbour":
            neighbours.append(dict(base, uf=r["uf"], d=r["d"], in_scope=bool(in_scope(rc))))
        else:
            others.append(dict(base, uf=r["uf"], d=r["d"]))
    lng, lat = self_row.get("centroid_lng"), self_row.get("centroid_lat")
    if lng is not None and lat is not None:
        self_point = _pt(*proj.p(float(lng), float(lat)))
    else:
        f = next((f for f in features if f.kind == "self"), None)
        self_point = _pt(f.x, f.y) if f else None
    seat_point = None
    if seat_lnglat is not None:
        sx, sy = proj.p(*seat_lnglat)
        seat_point = _pt(sx, sy) if _in_viewport(sx, sy) else None
    city = (
        dict(nearest_city, x=seat_point[0], y=seat_point[1])
        if nearest_city and seat_point
        else None
    )
    return {
        "viewbox": f"0 0 {MAP_W} {MAP_H}",
        "self": me,
        "neighbours": neighbours,
        "others": others,
        "states": [{"uf": s["uf"], "d": s["d"]} for s in state_rows],
        "labels": place_labels(features, self_row["uf"], city=city),
        "points": {"self": self_point, "nearest_city": seat_point},
        "scale": scale_bar(proj.px_per_km),
    }


_PLACE_COLUMNS = """ibge_code, municipality_name, uf, immediate_region, immediate_region_code,
       intermediate_region, intermediate_region_code, centroid_lat, centroid_lng"""

_REGION_ROWS_SQL = f"""
    SELECT {_PLACE_COLUMNS} FROM municipalities WHERE intermediate_region_code = %s
"""
_ROW_BY_CODE_SQL = f"SELECT {_PLACE_COLUMNS} FROM municipalities WHERE ibge_code = %s"

_EXTENT_SQL = """
    SELECT ST_XMin(e) AS minx, ST_YMin(e) AS miny, ST_XMax(e) AS maxx, ST_YMax(e) AS maxy
    FROM (SELECT ST_Extent(geometry) AS e FROM municipalities
          WHERE ibge_code = ANY(%s) AND geometry IS NOT NULL) s
"""

# Projected with the frame's affine transform, clipped just beyond the viewport
# (y is negated: ST_AsSVG writes -y), simplified in pixels.
_FRAME_CTE = """
    WITH framed AS (
        SELECT ibge_code, municipality_name, uf, geometry,
               ST_ClipByBox2D(
                   ST_Affine(geometry, %(a)s, 0, 0, %(e)s, %(xoff)s, %(yoff)s),
                   ST_MakeEnvelope(%(cx0)s, %(cy0)s, %(cx1)s, %(cy1)s)
               ) AS p
        FROM municipalities
        WHERE geometry && ST_MakeEnvelope(%(x0)s, %(y0)s, %(x1)s, %(y1)s, 4326)
    ), shown AS (
        SELECT * FROM framed WHERE NOT ST_IsEmpty(p)
    )
"""
_POLYGONS_SQL = _FRAME_CTE + """
    SELECT ibge_code, municipality_name, uf, ST_Area(geometry) AS area,
           CASE WHEN ibge_code = %(code)s
                THEN ST_AsSVG(ST_SimplifyPreserveTopology(p, %(tol)s), 0, 1)
                WHEN ibge_code = ANY(%(near)s)
                THEN ST_AsSVG(ST_SimplifyPreserveTopology(p, %(tol_near)s), 0, 0)
                ELSE ST_AsSVG(ST_SimplifyPreserveTopology(p, %(tol_far)s), 0, 0)
           END AS d,
           ST_X(ST_PointOnSurface(p)) AS lx, -ST_Y(ST_PointOnSurface(p)) AS ly,
           ST_XMax(p) - ST_XMin(p) AS bw, -ST_YMax(p) AS top, -ST_YMin(p) AS bottom,
           CASE WHEN ibge_code = %(code)s THEN ST_Length(ST_Intersection(p, ST_SetSRID(
               ST_MakeLine(ST_MakePoint(ST_XMin(p) - 1, ST_Y(ST_PointOnSurface(p))),
                           ST_MakePoint(ST_XMax(p) + 1, ST_Y(ST_PointOnSurface(p)))),
               ST_SRID(p))))
           END AS row_w
    FROM shown
"""
# Border lines of every state other than the home one inside the frame: that
# covers the home state's border and any border between two other states. The
# union runs on a half-pixel grid (the shapes are already in pixels): without
# it Brasília's frame took 2.7 s of a 4.2 s cold request.
_STATES_SQL = _FRAME_CTE + """
    SELECT uf,
           ST_AsSVG(ST_SimplifyPreserveTopology(
               ST_Boundary(ST_Union(p, %(grid)s)), %(tol_far)s), 0, 0)
               AS d
    FROM shown WHERE uf <> %(self_uf)s GROUP BY uf ORDER BY uf
"""


def _frame_params(proj: Proj) -> dict:
    a, e, xoff, yoff = proj.affine()
    x0, y0, x1, y1 = proj.viewport_bbox()
    m = _CLIP_MARGIN_PX
    return {
        "a": a,
        "e": e,
        "xoff": xoff,
        "yoff": yoff,
        "x0": x0,
        "y0": y0,
        "x1": x1,
        "y1": y1,
        "cx0": -m,
        "cy0": -(MAP_H + m),
        "cx1": MAP_W + m,
        "cy1": m,
        "tol": MAP_SIMPLIFY_PX,
        "tol_near": MAP_NEIGHBOUR_SIMPLIFY_PX,
        "tol_far": MAP_BACKGROUND_SIMPLIFY_PX,
        "grid": STATE_UNION_GRID_PX,
    }


def _load_map(cur, self_row: dict, seat_lnglat, in_scope, nearest_city=None) -> dict | None:
    code = str(self_row["ibge_code"])
    cur.execute(
        _NEIGHBOURS_SQL,
        {"code": code, "tol": _NEIGHBOUR_TOLERANCE_DEG, "max_vertices": _SUBDIVIDE_MAX_VERTICES},
    )
    neighbour_codes = {str(r["ibge_code"]) for r in cur.fetchall()}
    cur.execute(_EXTENT_SQL, ([code, *neighbour_codes],))
    ext = cur.fetchone()
    if not ext or ext["minx"] is None:
        return None
    frame = frame_from_bbox(ext["minx"], ext["miny"], ext["maxx"], ext["maxy"])
    proj = Proj.fit(*frame, MAP_W, MAP_H)
    params = dict(_frame_params(proj), code=code, near=list(neighbour_codes))
    cur.execute(_POLYGONS_SQL, params)
    polygons = cur.fetchall()
    states: list[dict] = []
    if len({r["uf"] for r in polygons}) > 1:
        cur.execute(_STATES_SQL, dict(params, self_uf=self_row["uf"]))
        states = [r for r in cur.fetchall() if r["d"]]
    return shape_map(
        proj, self_row, polygons, neighbour_codes, states, seat_lnglat, in_scope, nearest_city
    )


_INSET_EXTENT_SQL = """
    SELECT ST_XMin(e) AS minx, ST_YMin(e) AS miny, ST_XMax(e) AS maxx, ST_YMax(e) AS maxy
    FROM (SELECT ST_Extent(COALESCE(geometry_overview, geometry)) AS e
          FROM municipalities WHERE uf = %s) s
"""
# The gaps between simplified municipal outlines survive the union as thin
# holes (and specks); holes and parts under `min_area` are dropped. No state
# encloses another (the Federal District also borders Minas Gerais), but a real
# hole above the threshold would stay.
_INSET_STATE_SQL = """
    WITH u AS (
        SELECT ST_Union(COALESCE(geometry_overview, geometry), %(pre)s) AS g
        FROM municipalities WHERE uf = %(uf)s
    ), parts AS (
        SELECT (ST_Dump(g)).geom AS p FROM u
    ), filled AS (
        SELECT ST_MakePolygon(
                   ST_ExteriorRing(p),
                   ARRAY(SELECT ST_ExteriorRing(r.geom) FROM ST_DumpRings(p) r
                         WHERE r.path[1] > 0 AND ST_Area(r.geom) > %(min_area)s)
               ) AS p
        FROM parts WHERE ST_Area(p) > %(min_area)s
    )
    SELECT ST_AsSVG(ST_SimplifyPreserveTopology(
               ST_Affine(ST_Collect(p), %(a)s, 0, 0, %(e)s, %(xoff)s, %(yoff)s),
               %(tol)s), 0, 0) AS d
    FROM filled
"""
_INSET_LOCAL_SQL = """
    SELECT
      (SELECT ST_AsSVG(ST_SimplifyPreserveTopology(
                 ST_Affine(geometry, %(a)s, 0, 0, %(e)s, %(xoff)s, %(yoff)s), %(tol)s), 0, 1)
       FROM municipalities WHERE ibge_code = %(code)s) AS self,
      (SELECT ST_AsSVG(ST_SimplifyPreserveTopology(
                 ST_Affine(ST_Union(geometry), %(a)s, 0, 0, %(e)s, %(xoff)s, %(yoff)s),
                 %(tol)s), 0, 1)
       FROM municipalities WHERE immediate_region_code = %(region)s) AS region
"""

# Per process, per UF: the state outline does not change between loads of the
# municipal mesh, and the union costs a second or more for a large state.
_INSET_CACHE: dict[str, dict] = {}


def _inset_base(cur, uf: str) -> dict | None:
    if uf in _INSET_CACHE:
        return _INSET_CACHE[uf]
    cur.execute(_INSET_EXTENT_SQL, (uf,))
    ext = cur.fetchone()
    if not ext or ext["minx"] is None:
        return None
    proj = Proj.fit(
        ext["minx"], ext["miny"], ext["maxx"], ext["maxy"], INSET_W, INSET_H, pad=INSET_PAD
    )
    a, e, xoff, yoff = proj.affine()
    # Union on a grid of ~half an inset pixel (in degrees): robust against the
    # slivers between municipalities, and cheap; the inset cannot show finer.
    params = {"a": a, "e": e, "xoff": xoff, "yoff": yoff, "tol": INSET_SIMPLIFY_PX}
    # Anything under ~2 × 2 inset pixels (in degrees²) is noise at 220 px.
    cur.execute(_INSET_STATE_SQL, dict(params, pre=0.5 / proj.s, min_area=(2 / proj.s) ** 2, uf=uf))
    row = cur.fetchone()
    base = {"proj": proj, "state": row["d"] if row else None}
    _INSET_CACHE[uf] = base
    return base


def _inset_point(proj: Proj, row: dict | None) -> list[float] | None:
    if not row or row.get("centroid_lng") is None or row.get("centroid_lat") is None:
        return None
    return _pt(*proj.p(float(row["centroid_lng"]), float(row["centroid_lat"])))


def _load_inset(cur, self_row: dict, capital_row: dict | None) -> dict | None:
    base = _inset_base(cur, self_row["uf"])
    if base is None:
        return None
    proj: Proj = base["proj"]
    a, e, xoff, yoff = proj.affine()
    params = {"a": a, "e": e, "xoff": xoff, "yoff": yoff, "tol": INSET_SIMPLIFY_PX}
    cur.execute(
        _INSET_LOCAL_SQL,
        dict(
            params,
            code=str(self_row["ibge_code"]),
            region=self_row.get("immediate_region_code"),
        ),
    )
    local = cur.fetchone() or {}
    is_capital = capital_row is not None and str(capital_row["ibge_code"]) == str(
        self_row["ibge_code"]
    )
    return {
        "viewbox": f"0 0 {INSET_W} {INSET_H}",
        "state": base["state"],
        "region": local.get("region"),
        "self": local.get("self"),
        "self_point": _inset_point(proj, self_row),
        "capital_point": None if is_capital else _inset_point(proj, capital_row),
    }


def load_place(cur, self_row: dict, in_scope: Callable[[str], bool]) -> dict:
    """Centroid, reference city, capital, hero map and state inset."""
    region_rows: list[dict] = []
    if self_row.get("intermediate_region_code"):
        cur.execute(_REGION_ROWS_SQL, (self_row["intermediate_region_code"],))
        region_rows = [dict(r) for r in cur.fetchall()]
    nearest = reference_city(self_row, region_rows)
    seat_lnglat = None
    if nearest is not None:
        seat = next(r for r in region_rows if str(r["ibge_code"]) == nearest["ibge_code"])
        if seat.get("centroid_lng") is not None and seat.get("centroid_lat") is not None:
            seat_lnglat = (float(seat["centroid_lng"]), float(seat["centroid_lat"]))
    capital_row = None
    capital_code = CAPITAL_BY_UF.get(self_row["uf"])
    if capital_code:
        cur.execute(_ROW_BY_CODE_SQL, (capital_code,))
        found = cur.fetchone()
        capital_row = dict(found) if found else None
    lat, lng = self_row.get("centroid_lat"), self_row.get("centroid_lng")
    return {
        "centroid": (
            {"lat": round(float(lat), 4), "lng": round(float(lng), 4)}
            if lat is not None and lng is not None
            else None
        ),
        "nearest_city": nearest,
        "capital": capital_of(self_row, capital_row),
        "map": _load_map(cur, self_row, seat_lnglat, in_scope, nearest),
        "inset": _load_inset(cur, self_row, capital_row),
    }


# ---------- the whole profile ----------

_VIEW_EXISTS_SQL = "SELECT to_regclass(%s) IS NOT NULL AS exists"


def _has_energy(cur, ibge: str, cp2b_view: str) -> bool:
    """A served N4 for the municipality (0 included: a modelled zero is a result)."""
    cur.execute(_VIEW_EXISTS_SQL, (f"public.{cp2b_view}",))
    row = cur.fetchone()
    if not row or not row["exists"]:
        return False
    # The view name is a module constant from the endpoint, never user input.
    cur.execute(
        f"SELECT ch4_cp2b_n4_m3_year FROM {cp2b_view} WHERE ibge_code = %s",  # nosec B608
        (int(ibge),),
    )
    row = cur.fetchone()
    return bool(row) and row["ch4_cp2b_n4_m3_year"] is not None


def build_profile(conn, ibge: str, in_scope: Callable[[str], bool], cp2b_view: str) -> dict | None:
    """The /profile payload, or None for an unknown code."""
    cur = conn.cursor()
    try:
        cur.execute(_ROW_BY_CODE_SQL, (ibge,))
        found = cur.fetchone()
        if not found:
            return None
        row = dict(found)
        people = load_people(cur, ibge, row["uf"])
        land = load_land(cur, ibge)
        production = load_production(cur, ibge)
        place = load_place(cur, row, in_scope)
        energy = _has_energy(cur, ibge, cp2b_view)
    finally:
        cur.close()
    return {
        "ibge_code": ibge,
        "name": row["municipality_name"],
        "uf": row["uf"],
        "regions": {
            "immediate": {"code": row["immediate_region_code"], "name": row["immediate_region"]},
            "intermediate": {
                "code": row["intermediate_region_code"],
                "name": row["intermediate_region"],
            },
        },
        "place": place,
        "people": people,
        "land": land,
        "production": production,
        "available": {
            "people": people is not None,
            "land": land is not None,
            "production": production is not None,
            "energy": energy,
        },
    }
