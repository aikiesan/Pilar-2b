"""Biomass Monitor feedstock map: PPM herds and aquaculture, SNIS urban waste.

Contract: docs/monitor/api-contract.md, `GET /feedstock-map`. Behind the same
MONITOR_ENABLED flag as the other Monitor routes (404 while it is off).

The rest of the Monitor reads bbp through `pilar_reader`; this route reads
public.municipality_timeseries, so it uses the app's own pool and opens every
transaction read-only on top of it.
"""

from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator, Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.database import get_db
from app.core.response_cache import cached_json_response
from app.services import feedstock_map as svc
from app.services.feedstock_map import FeedstockError
from app.services.monitor_state import narrow_to_state, state_code

CACHE_TTL = 900


def _enabled() -> None:
    if not settings.MONITOR_ENABLED:
        raise HTTPException(status_code=404, detail="Not Found")


router = APIRouter(dependencies=[Depends(_enabled)])


@contextmanager
def _read_only_cursor() -> Iterator:
    """A cursor in a read-only transaction, always rolled back.

    A pooled connection can come back in autocommit mode, where SET
    TRANSACTION does nothing, so autocommit is off for the read and restored.
    """
    with get_db() as conn:
        autocommit = conn.autocommit
        conn.autocommit = False
        try:
            with conn.cursor() as cur:
                cur.execute("SET TRANSACTION READ ONLY")
                yield cur
        finally:
            conn.rollback()
            conn.autocommit = autocommit


read_only_cursor = _read_only_cursor


def _error(e: FeedstockError) -> JSONResponse:
    return JSONResponse(status_code=e.status, content={"code": e.code, "message": e.message})


def _build(variable: Optional[str], year: Optional[str], uf: Optional[str]) -> dict:
    with read_only_cursor() as cur:
        national = svc.get_feedstock_map(cur, variable, year)
    return narrow_to_state(national, uf) if uf else national


@router.get("/feedstock-map")
def feedstock_map(
    request: Request,
    variable: Optional[str] = None,
    year: Optional[str] = None,
    uf: Optional[str] = None,
) -> Response:
    if request.query_params.get("format") not in (None, "", "json"):
        return _error(FeedstockError(400, "bad_param", "format=csv is not offered on this route"))
    if uf and state_code(uf) is None:
        return _error(FeedstockError(400, "bad_param", "uf must be a state, like SP"))
    uf = uf.upper() if uf else None
    # urlencode: a value holding & or = cannot pose as another parameter.
    query = urlencode(
        [(k, v) for k, v in (("variable", variable), ("year", year), ("uf", uf)) if v]
    )
    try:
        # The connection is opened inside build, so a cache hit opens none.
        return cached_json_response(
            request,
            f"monitor:feedstock-map:{query}",
            lambda: _build(variable, year, uf),
            ttl=CACHE_TTL,
            pool="monitor",
        )
    except FeedstockError as e:
        return _error(e)


def _build_series(variable: Optional[str], level: Optional[str], code: Optional[str]) -> dict:
    with read_only_cursor() as cur:
        return svc.get_feedstock_series(cur, variable, level, code)


@router.get("/feedstock-timeseries")
def feedstock_timeseries(
    request: Request,
    variable: Optional[str] = None,
    level: Optional[str] = None,
    code: Optional[str] = None,
) -> Response:
    if request.query_params.get("format") not in (None, "", "json"):
        return _error(FeedstockError(400, "bad_param", "format=csv is not offered on this route"))
    # sp and SP are one answer, cached once.
    code = code.upper() if code else None
    query = urlencode(
        [(k, v) for k, v in (("variable", variable), ("level", level), ("code", code)) if v]
    )
    try:
        return cached_json_response(
            request,
            f"monitor:feedstock-timeseries:{query}",
            lambda: _build_series(variable, level, code),
            ttl=CACHE_TTL,
            pool="monitor",
        )
    except FeedstockError as e:
        return _error(e)
