"""Biomass Monitor API: bbp releases, read-only.

Contract: docs/monitor/api-contract.md. Behind MONITOR_ENABLED: while it is
off, every route answers 404 as if it did not exist.
"""

from __future__ import annotations

from typing import Callable, Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.monitor_db import monitor_connection
from app.core.response_cache import cached_json_response
from app.services import monitor_service as svc
from app.services.monitor_service import MonitorError
from app.services.monitor_state import place_filter, region_ufs

CACHE_TTL = 900
RELEASES_TTL = 60


def _enabled() -> None:
    if not settings.MONITOR_ENABLED:
        raise HTTPException(status_code=404, detail="Not Found")


router = APIRouter(dependencies=[Depends(_enabled)])


def _error(e: MonitorError) -> JSONResponse:
    return JSONResponse(status_code=e.status, content={"code": e.code, "message": e.message})


def _serve(
    request: Request,
    route: str,
    release: Optional[str],
    params: dict,
    build: Callable,
    to_csv: Optional[Callable[[dict], str]] = None,
    ttl: int = CACHE_TTL,
) -> Response:
    """Resolve the release, then serve `build(cur)` from the cache (or as CSV).

    `format` is read here for every route, so a route without a CSV form
    answers 400 instead of silently serving JSON.
    """
    fmt = request.query_params.get("format")
    if fmt not in (None, "", "json", "csv"):
        return _error(MonitorError(400, "bad_param", "format must be json or csv"))
    if fmt == "csv" and to_csv is None:
        return _error(MonitorError(400, "bad_param", "format=csv is not offered on this route"))
    try:
        with monitor_connection() as conn:
            with conn.cursor() as cur:
                rel = svc.resolve_release(cur, release)
                if fmt == "csv":
                    payload = build(cur)
                    return Response(
                        content=to_csv(payload),
                        media_type="text/csv; charset=utf-8",
                        headers={
                            "Content-Disposition": (
                                f'attachment; filename="monitor_{route}_r{rel["release_id"]}.csv"'
                            ),
                            "Cache-Control": "public, max-age=60",
                        },
                    )
                # urlencode: a value holding & or = cannot pose as another parameter.
                query = urlencode(
                    [(k, params[k]) for k in sorted(params) if params[k] not in (None, "")]
                )
                key = f"monitor:{route}:{query}:r{rel['release_id']}"
                return cached_json_response(
                    request, key, lambda: build(cur), ttl=ttl, pool="monitor"
                )
    except MonitorError as e:
        return _error(e)


@router.get("/releases")
def releases(request: Request):
    # Short TTL: pruning an old release leaves the current id, and so the key, as is.
    return _serve(request, "releases", None, {}, svc.get_releases, ttl=RELEASES_TTL)


@router.get("/crops")
def crops(request: Request, release: Optional[str] = None):
    return _serve(request, "crops", release, {}, lambda cur: svc.get_crops(cur, release))


@router.get("/areas")
def areas(
    request: Request,
    release: Optional[str] = None,
    level: Optional[str] = None,
    q: Optional[str] = None,
    parent: Optional[str] = None,
):
    return _serve(
        request,
        "areas",
        release,
        {"level": level, "q": q, "parent": parent},
        lambda cur: svc.get_areas(cur, release, level, q, parent),
    )


@router.get("/timeseries")
def timeseries(
    request: Request,
    crop: Optional[str] = None,
    level: Optional[str] = None,
    code: Optional[str] = None,
    metric: Optional[str] = None,
    year_from: Optional[str] = None,
    year_to: Optional[str] = None,
    release: Optional[str] = None,
):
    return _serve(
        request,
        "timeseries",
        release,
        {
            "crop": crop,
            "level": level,
            "code": code,
            "metric": metric,
            "year_from": year_from,
            "year_to": year_to,
        },
        lambda cur: svc.get_timeseries(cur, release, crop, level, code, metric, year_from, year_to),
        to_csv=svc.timeseries_csv,
    )


@router.get("/place-crops")
def place_crops(
    request: Request,
    uf: Optional[str] = None,
    region: Optional[str] = None,
    release: Optional[str] = None,
):
    asked = place_filter(uf, region)
    if isinstance(asked, str) or not asked[0]:
        why = asked if isinstance(asked, str) else "give uf or region"
        return _error(MonitorError(400, "bad_param", why))
    place = asked[0]
    ufs = [place["uf"]] if "uf" in place else region_ufs(place["region"])
    return _serve(
        request,
        "place-crops",
        release,
        place,
        lambda cur: svc.get_place_crops(cur, release, ufs),
    )


@router.get("/coverage")
def coverage(request: Request, release: Optional[str] = None):
    return _serve(
        request,
        "coverage",
        release,
        {},
        lambda cur: svc.get_coverage(cur, release),
        to_csv=svc.coverage_csv,
    )


@router.get("/checks")
def checks(request: Request, release: Optional[str] = None):
    return _serve(request, "checks", release, {}, lambda cur: svc.get_checks(cur, release))


@router.get("/geometry")
def geometry(
    request: Request,
    release: Optional[str] = None,
    level: Optional[str] = None,
    kind: Optional[str] = None,
):
    return _serve(
        request,
        "geometry",
        release,
        {"level": level, "kind": kind or "outline"},
        lambda cur: svc.get_geometry(cur, release, level, kind),
    )


@router.get("/map")
def map_values(
    request: Request,
    crop: Optional[str] = None,
    metric: Optional[str] = None,
    source: Optional[str] = None,
    year: Optional[str] = None,
    level: Optional[str] = None,
    uf: Optional[str] = None,
    region: Optional[str] = None,
    release: Optional[str] = None,
):
    asked = place_filter(uf, region)
    if isinstance(asked, str):
        return _error(MonitorError(400, "bad_param", asked))
    place, narrow = asked
    if place and level not in (None, "", "municipality"):
        return _error(
            MonitorError(400, "bad_param", "uf and region are for level=municipality only")
        )

    def build(cur):
        return narrow(svc.get_map(cur, release, crop, metric, source, year, level))

    # The place joins the cache key only when it is given.
    return _serve(
        request,
        "map",
        release,
        {
            "crop": crop,
            "metric": metric,
            "source": source,
            "year": year,
            "level": level,
            **place,
        },
        build,
    )
