"""Read-only connection pool for the Biomass Monitor.

The Monitor reads the bbp schema (Biomass_Brasil_Pipeline) and nothing else.
It connects as `pilar_reader` through MONITOR_DATABASE_URL, and every
transaction is opened read-only on top of that, so a bug in a query can never
write to bbp even if the role is misconfigured.
"""

from __future__ import annotations

import logging
import threading
from contextlib import contextmanager
from typing import Iterator

import psycopg2
from psycopg2 import pool
from psycopg2.extras import RealDictCursor

from app.core.config import settings

logger = logging.getLogger(__name__)

_pool: pool.ThreadedConnectionPool | None = None
_lock = threading.Lock()

MAX_CONNECTIONS = 8
# psycopg2's pool fails at once when every connection is out. The queries take a tenth of a
# second, so a request over the limit waits its turn, up to WAIT_S. Short on purpose: each
# one waiting holds a worker thread, and a stalled database would take them all.
WAIT_S = 3.0
_turns = threading.BoundedSemaphore(MAX_CONNECTIONS)

_OPTIONS = "-c default_transaction_read_only=on -c statement_timeout=15000 -c client_encoding=UTF8"


def _get_pool() -> pool.ThreadedConnectionPool:
    global _pool
    if _pool is None:
        with _lock:
            if _pool is None:
                dsn = settings.MONITOR_DATABASE_URL
                if not dsn:
                    # Read-only transactions still hold, but the role is the app's.
                    logger.warning(
                        "MONITOR_DATABASE_URL is unset: the Monitor reads bbp with "
                        "DATABASE_URL's role instead of pilar_reader"
                    )
                    dsn = settings.DATABASE_URL
                _pool = pool.ThreadedConnectionPool(
                    minconn=1,
                    maxconn=MAX_CONNECTIONS,
                    dsn=dsn,
                    cursor_factory=RealDictCursor,
                    connect_timeout=10,
                    options=_OPTIONS,
                )
                logger.info("Monitor read-only pool initialized (max=%d)", MAX_CONNECTIONS)
    return _pool


@contextmanager
def monitor_connection() -> Iterator[psycopg2.extensions.connection]:
    """A pooled read-only connection. Always rolled back: nothing is written."""
    if not _turns.acquire(timeout=WAIT_S):
        raise pool.PoolError("no Monitor connection came free in time")
    try:
        with _pooled() as conn:
            yield conn
    finally:
        _turns.release()


@contextmanager
def _pooled() -> Iterator[psycopg2.extensions.connection]:
    p = _get_pool()
    conn = p.getconn()
    try:
        yield conn
    finally:
        # A connection that died mid-request (a restart, a timeout) is closed,
        # not handed to the next request.
        broken = False
        try:
            conn.rollback()
        except Exception:
            broken = True
        p.putconn(conn, close=broken or bool(conn.closed))
