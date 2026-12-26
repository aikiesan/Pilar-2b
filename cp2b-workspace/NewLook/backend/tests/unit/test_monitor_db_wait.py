"""The Monitor's pool: more requests than connections wait their turn instead of failing."""

import threading
import time

import pytest
from psycopg2.pool import PoolError

from app.core import monitor_db


class _Conn:
    closed = 0

    def rollback(self):
        pass


class _Pool:
    """psycopg2's rule: past maxconn, getconn raises at once."""

    def __init__(self, size):
        self.size, self.out, self.lock = size, 0, threading.Lock()

    def getconn(self):
        with self.lock:
            if self.out >= self.size:
                raise PoolError("connection pool exhausted")
            self.out += 1
        return _Conn()

    def putconn(self, conn, close=False):
        with self.lock:
            self.out -= 1


@pytest.fixture
def small(monkeypatch):
    pool = _Pool(2)
    monkeypatch.setattr(monitor_db, "_get_pool", lambda: pool)
    monkeypatch.setattr(monitor_db, "_turns", threading.BoundedSemaphore(2))
    return pool


def test_requests_over_the_limit_wait_and_are_all_served(small):
    served, failed = [], []

    def ask(n):
        try:
            with monitor_db.monitor_connection():
                time.sleep(0.01)
                served.append(n)
        except PoolError as e:
            failed.append(e)

    threads = [threading.Thread(target=ask, args=(n,)) for n in range(12)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert (len(served), failed, small.out) == (12, [], 0)


def test_a_request_that_waited_too_long_fails_as_before(small, monkeypatch):
    monkeypatch.setattr(monitor_db, "WAIT_S", 0.02)
    with monitor_db.monitor_connection(), monitor_db.monitor_connection():
        with pytest.raises(PoolError):
            with monitor_db.monitor_connection():
                pass


def test_an_error_inside_gives_the_turn_back(small):
    for _ in range(4):
        with pytest.raises(ValueError):
            with monitor_db.monitor_connection():
                raise ValueError
    with monitor_db.monitor_connection():
        assert small.out == 1
