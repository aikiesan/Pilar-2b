"""?uf= on the Monitor's two map routes. Without it, the answer must not change by a byte."""

from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import monitor, monitor_feedstock
from app.core.config import settings
from app.core.response_cache import clear_cache
from app.main import app

PAYLOAD = {
    "level": "municipality",
    "year": 2024,
    "values": {**{f"35{n:05d}": float(n) for n in range(1, 7)}, "3100001": 900.0},
    "counts": {"with_value": 7, "total": 7},
    "breaks": [1.0, 2.0, 3.0, 4.0],
    "classing": "quantile",
    "breaks_source": "bbp",
}
ROUTES = [
    ("/api/v1/monitor/map", {"crop": "soybean", "metric": "area", "source": "pam"}),
    ("/api/v1/monitor/feedstock-map", {"variable": "bovino"}),
]


@pytest.fixture(autouse=True)
def served(monkeypatch):
    clear_cache()

    class Conn:
        @contextmanager
        def cursor(self):
            yield object()

    @contextmanager
    def connection():
        yield Conn()

    @contextmanager
    def cursor():
        yield object()

    state = {"payload": PAYLOAD}
    monkeypatch.setattr(settings, "MONITOR_ENABLED", True)
    monkeypatch.setattr(monitor, "monitor_connection", connection)
    monkeypatch.setattr(monitor.svc, "resolve_release", lambda cur, r: {"release_id": 1})
    monkeypatch.setattr(monitor.svc, "get_map", lambda *a: state["payload"])
    monkeypatch.setattr(monitor_feedstock, "read_only_cursor", cursor)
    monkeypatch.setattr(monitor_feedstock.svc, "get_feedstock_map", lambda *a: state["payload"])
    yield state
    clear_cache()


@pytest.mark.parametrize("url,params", ROUTES)
def test_the_state_and_the_country_are_cached_apart(url, params):
    with TestClient(app) as c:
        before = c.get(url, params=params).content
        state = c.get(url, params={**params, "uf": "SP"}).json()
        after = c.get(url, params=params).content
    assert len(state["values"]) == 6
    assert state["breaks_source"] == "api_state"
    assert before == after
    assert b'"uf"' not in before and b"3100001" in before


@pytest.mark.parametrize("url,params", ROUTES)
def test_either_case_of_the_sigla_is_the_same_state(url, params):
    with TestClient(app) as c:
        assert c.get(url, params={**params, "uf": "sp"}).json()["uf"] == "SP"


@pytest.mark.parametrize("url,params", ROUTES)
def test_an_unknown_state_is_refused(url, params):
    with TestClient(app) as c:
        r = c.get(url, params={**params, "uf": "XX"})
    assert r.status_code == 400
    assert r.json()["code"] == "bad_param"


def test_the_state_filter_is_for_the_municipality_map_only(served):
    served["payload"] = {**PAYLOAD, "level": "uf", "values": {"35": 1.0}}
    url, params = ROUTES[0]
    with TestClient(app) as c:
        r = c.get(url, params={**params, "level": "uf", "uf": "SP"})
    assert r.status_code == 400
    assert r.json()["code"] == "bad_param"
