"""monitor_connection: a connection that died is closed, not pooled again."""

import pytest

from app.core import monitor_db


class Conn:
    def __init__(self, dead):
        self.closed = 2 if dead else 0
        self.dead = dead

    def rollback(self):
        if self.dead:
            raise RuntimeError("server closed the connection")


class Pool:
    def __init__(self, conn):
        self.conn, self.returned = conn, None

    def getconn(self):
        return self.conn

    def putconn(self, conn, close=False):
        self.returned = close


@pytest.mark.parametrize("dead", [False, True])
def test_dead_connection_is_closed(monkeypatch, dead):
    pool = Pool(Conn(dead))
    monkeypatch.setattr(monitor_db, "_get_pool", lambda: pool)
    with monitor_db.monitor_connection():
        pass
    assert pool.returned is dead
