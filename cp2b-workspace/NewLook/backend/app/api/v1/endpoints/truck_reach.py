"""Truck reach: stored truck routes around each biogas and biomethane site in SP.

Built offline by scripts/build_truck_reach.py and loaded into the truck_*
tables (migration 042). A request only reads rows; nothing is routed here.

    GET /truck-reach/sites      the sites
    GET /truck-reach/{site_id}  one site's towns, route tree and pipeline route

Both need an approved account at level 1 (registered) or above, the rule the
map applies in frontend/src/lib/mapToolAccess.ts. No browser or proxy keeps an
answer: app/middleware/no_store.py.
"""

from __future__ import annotations

import json
import re

from fastapi import APIRouter, Depends, HTTPException, Response

from app.core.database import get_db
from app.core.json_default import json_default
from app.middleware.auth import require_authenticated, require_clearance

router = APIRouter(dependencies=[Depends(require_authenticated), Depends(require_clearance(1))])

_SITE_ID_RE = re.compile(r"^[A-Za-z0-9_]{1,40}$")


class _TruckReachUnavailable(Exception):
    pass


def _loaded(cursor) -> bool:
    cursor.execute("SELECT to_regclass('public.truck_build') IS NOT NULL AS ok")
    if not cursor.fetchone()["ok"]:
        return False
    cursor.execute("SELECT EXISTS (SELECT 1 FROM truck_build) AS ok")
    return bool(cursor.fetchone()["ok"])


def _build_sites() -> dict:
    with get_db() as conn:
        cur = conn.cursor()
        try:
            if not _loaded(cur):
                raise _TruckReachUnavailable
            cur.execute("SELECT built_at FROM truck_build")
            built_at = cur.fetchone()["built_at"]
            cur.execute("""
                SELECT site_id, name, kind, ibge_code, municipality, at_town_centre,
                       ST_X(geom) AS lon, ST_Y(geom) AS lat
                FROM truck_site ORDER BY site_id
                """)
            sites = [
                {
                    "site_id": r["site_id"],
                    "name": r["name"],
                    "kind": r["kind"],
                    "ibge_code": r["ibge_code"],
                    "municipality": r["municipality"],
                    "at_town_centre": r["at_town_centre"],
                    "lon": round(float(r["lon"]), 5),
                    "lat": round(float(r["lat"]), 5),
                }
                for r in cur.fetchall()
            ]
        finally:
            cur.close()
    return {"available": True, "built_at": built_at.isoformat(), "sites": sites}


def _json(body: dict) -> Response:
    raw = json.dumps(body, ensure_ascii=False, separators=(",", ":"), default=json_default)
    return Response(content=raw, media_type="application/json")


@router.get("/sites")
def get_truck_sites():
    """Every site Truck reach has routes for: id, name, type, town, position.

    An empty table answers {"available": false}.
    """
    try:
        return _json(_build_sites())
    except _TruckReachUnavailable:
        return {"available": False}


def _read_site(site_id: str) -> dict | None:
    with get_db() as conn:
        cur = conn.cursor()
        try:
            if not _loaded(cur):
                raise _TruckReachUnavailable
            cur.execute(
                """
                SELECT s.site_id, s.name, s.kind, s.ibge_code, s.municipality, s.snap_m,
                       s.at_town_centre,
                       ST_X(s.geom) AS lon, ST_Y(s.geom) AS lat,
                       r.tree, r.pipeline, r.built_at, r.graph_source
                FROM truck_site s JOIN truck_route r USING (site_id)
                WHERE s.site_id = %s
                """,
                (site_id,),
            )
            row = cur.fetchone()
            if row is None:
                return None
            cur.execute(
                """
                SELECT t.ibge_code, m.municipality_name AS name, t.minutes, t.km
                FROM truck_reach t
                LEFT JOIN municipalities m ON m.ibge_code = t.ibge_code
                WHERE t.site_id = %s
                ORDER BY t.minutes, t.ibge_code
                """,
                (site_id,),
            )
            towns = [
                {
                    "ibge_code": t["ibge_code"],
                    "name": t["name"],
                    "minutes": round(float(t["minutes"]), 1),
                    "km": round(float(t["km"]), 1),
                }
                for t in cur.fetchall()
            ]
            cur.execute("""
                SELECT caps, other_cap, town_limit_min, pipeline_limit_min, grid_m
                FROM truck_build
                """)
            build = cur.fetchone()
        finally:
            cur.close()
    return {
        "site": {
            "site_id": row["site_id"],
            "name": row["name"],
            "kind": row["kind"],
            "ibge_code": row["ibge_code"],
            "municipality": row["municipality"],
            "lon": round(float(row["lon"]), 5),
            "lat": round(float(row["lat"]), 5),
            "snap_m": row["snap_m"],
            "at_town_centre": row["at_town_centre"],
        },
        "caps": build["caps"],
        "other_cap": build["other_cap"],
        "town_limit_min": build["town_limit_min"],
        "pipeline_limit_min": build["pipeline_limit_min"],
        "grid_m": build["grid_m"],
        "built_at": row["built_at"].isoformat(),
        "graph_source": row["graph_source"],
        "towns": towns,
        "tree": row["tree"],
        "pipeline": row["pipeline"],
    }


@router.get("/{site_id}")
def get_truck_reach(site_id: str):
    """One site's truck reach: the town centres within 90 minutes (minutes and
    km to the site), the route tree that joins them, and the route to the
    nearest gas pipeline (null if none within 180 minutes).

    tree is flat [lon1, lat1, lon2, lat2, t1, t2, ...]: point 1 is the end
    nearer the site, reached at minute t1, so the map can grow every route from
    the site on one clock.

    Not kept in the in-process cache: this is one row by primary key.
    """
    if not _SITE_ID_RE.match(site_id):
        raise HTTPException(status_code=400, detail="site_id is not a site id")
    try:
        body = _read_site(site_id)
    except _TruckReachUnavailable:
        return {"available": False}
    if body is None:
        raise HTTPException(status_code=404, detail="No truck reach for this site")
    return _json(body)
