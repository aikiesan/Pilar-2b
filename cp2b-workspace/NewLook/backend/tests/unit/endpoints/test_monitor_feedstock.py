"""GET /api/v1/monitor/feedstock-map: the flag, errors, caching, read-only reads."""

from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import monitor_feedstock as ep
from app.core.config import settings
from app.core.response_cache import clear_cache
from app.main import app
from app.services.feedstock_map import FeedstockError

URL = "/api/v1/monitor/feedstock-map"
PAYLOAD = {"variable": "bovino", "source": "ibge_ppm", "year": 2023, "values": {}}
# Taken before the autouse fixture swaps it for a fake.
REAL_READ_ONLY_CURSOR = ep.read_only_cursor


@pytest.fixture(autouse=True)
def _monitor(monkeypatch):
    clear_cache()
    opened = []

    @contextmanager
    def fake_cursor():
        opened.append(1)
        yield object()

    monkeypatch.setattr(settings, "MONITOR_ENABLED", True)
    monkeypatch.setattr(ep, "read_only_cursor", fake_cursor)
    yield opened
    clear_cache()


def test_flag_off_hides_the_route(monkeypatch):
    monkeypatch.setattr(settings, "MONITOR_ENABLED", False)
    with TestClient(app) as c:
        assert c.get(URL, params={"variable": "bovino"}).status_code == 404


def test_error_is_code_and_message(monkeypatch):
    def boom(cur, variable, year):
        raise FeedstockError(400, "bad_param", "variable must be one of …")

    monkeypatch.setattr(ep.svc, "get_feedstock_map", boom)
    with TestClient(app) as c:
        r = c.get(URL, params={"variable": "leite"})
    assert r.status_code == 400
    assert r.json() == {"code": "bad_param", "message": "variable must be one of …"}


def test_params_reach_the_service(monkeypatch):
    seen = []

    def build(cur, variable, year):
        seen.append((variable, year))
        return PAYLOAD

    monkeypatch.setattr(ep.svc, "get_feedstock_map", build)
    with TestClient(app) as c:
        r = c.get(URL, params={"variable": "bovino", "year": "2023"})
    assert r.status_code == 200
    assert r.json() == PAYLOAD
    assert seen == [("bovino", "2023")]


def test_json_is_cached_with_etag_and_a_hit_opens_no_connection(monkeypatch, _monitor):
    calls = []

    def build(cur, variable, year):
        calls.append(1)
        return PAYLOAD

    monkeypatch.setattr(ep.svc, "get_feedstock_map", build)
    with TestClient(app) as c:
        a = c.get(URL, params={"variable": "bovino"})
        b = c.get(URL, params={"variable": "bovino"}, headers={"If-None-Match": a.headers["etag"]})
    assert (a.status_code, b.status_code, len(calls), len(_monitor)) == (200, 304, 1, 1)


def test_cache_key_tells_variables_apart(monkeypatch):
    monkeypatch.setattr(
        ep.svc, "get_feedstock_map", lambda cur, variable, year: {**PAYLOAD, "variable": variable}
    )
    with TestClient(app) as c:
        a = c.get(URL, params={"variable": "bovino"}).json()
        b = c.get(URL, params={"variable": "ovino"}).json()
    assert (a["variable"], b["variable"]) == ("bovino", "ovino")


def test_csv_is_not_offered(monkeypatch):
    monkeypatch.setattr(ep.svc, "get_feedstock_map", lambda cur, variable, year: PAYLOAD)
    with TestClient(app) as c:
        r = c.get(URL, params={"variable": "bovino", "format": "csv"})
    assert r.status_code == 400
    assert r.json()["code"] == "bad_param"


class _Cur:
    def __init__(self, log):
        self.log = log

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.log.append("cursor closed")

    def execute(self, sql):
        self.log.append(sql)


class _Conn:
    def __init__(self, autocommit):
        self.autocommit = autocommit
        self.log = []

    def cursor(self):
        return _Cur(self.log)

    def rollback(self):
        self.log.append(f"rollback autocommit={self.autocommit}")


@pytest.mark.parametrize("autocommit", [True, False])
def test_read_only_cursor_opens_a_read_only_transaction_and_rolls_it_back(monkeypatch, autocommit):
    """A pooled connection may come back in autocommit mode (get_db_transaction
    leaves it so), where SET TRANSACTION would be a no-op: it is switched off
    for the read and restored after."""
    conn = _Conn(autocommit)

    @contextmanager
    def fake_get_db():
        yield conn

    monkeypatch.setattr(ep, "get_db", fake_get_db)
    with REAL_READ_ONLY_CURSOR() as cur:
        cur.execute("SELECT 1")
    assert conn.log == [
        "SET TRANSACTION READ ONLY",
        "SELECT 1",
        "cursor closed",
        "rollback autocommit=False",
    ]
    assert conn.autocommit is autocommit


SERIES_URL = "/api/v1/monitor/feedstock-timeseries"


def test_series_params_reach_the_service_and_scopes_have_their_own_cache(monkeypatch, _monitor):
    seen = []

    def build(cur, variable, level, code):
        seen.append((variable, level, code))
        return {"code": code}

    monkeypatch.setattr(ep.svc, "get_feedstock_series", build)
    with TestClient(app) as c:
        sp = c.get(SERIES_URL, params={"variable": "bovino", "level": "uf", "code": "SP"})
        c.get(SERIES_URL, params={"variable": "bovino", "level": "uf", "code": "SP"})
        br = c.get(SERIES_URL, params={"variable": "bovino", "level": "brazil", "code": "BR"})
    assert (sp.json(), br.json()) == ({"code": "SP"}, {"code": "BR"})
    assert seen == [("bovino", "uf", "SP"), ("bovino", "brazil", "BR")]
    assert len(_monitor) == 2


def test_a_series_code_is_cached_once_whatever_its_case(monkeypatch, _monitor):
    monkeypatch.setattr(ep.svc, "get_feedstock_series", lambda cur, v, level, code: {"code": code})
    with TestClient(app) as c:
        for code in ("sp", "SP"):
            r = c.get(SERIES_URL, params={"variable": "bovino", "level": "uf", "code": code})
            assert r.json() == {"code": "SP"}
    assert len(_monitor) == 1


def test_series_errors_and_the_flag(monkeypatch):
    with TestClient(app) as c:
        bad = c.get(SERIES_URL, params={"variable": "leite", "level": "uf", "code": "SP"})
        csv = c.get(
            SERIES_URL,
            params={"variable": "bovino", "level": "uf", "code": "SP", "format": "csv"},
        )
        monkeypatch.setattr(settings, "MONITOR_ENABLED", False)
        off = c.get(SERIES_URL, params={"variable": "bovino", "level": "uf", "code": "SP"})
    assert (bad.status_code, bad.json()["code"]) == (400, "bad_param")
    assert (csv.status_code, csv.json()["code"]) == (400, "bad_param")
    assert off.status_code == 404
