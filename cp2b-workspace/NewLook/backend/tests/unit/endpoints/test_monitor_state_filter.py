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


@pytest.mark.parametrize("url,params", ROUTES)
def test_a_region_is_narrowed_and_cached_apart(url, params):
    with TestClient(app) as c:
        before = c.get(url, params=params).content
        south_east = c.get(url, params={**params, "region": "sudeste"}).json()
        north = c.get(url, params={**params, "region": "norte"}).json()
        after = c.get(url, params=params).content
    assert len(south_east["values"]) == 7
    assert (south_east["region"], south_east["breaks_source"]) == ("sudeste", "api_region")
    assert north["values"] == {}
    assert before == after and b'"region"' not in before


@pytest.mark.parametrize("url,params", ROUTES)
@pytest.mark.parametrize("bad", [{"region": "leste"}, {"region": "sul", "uf": "PR"}])
def test_an_unknown_region_or_two_places_at_once_are_refused(url, params, bad):
    with TestClient(app) as c:
        r = c.get(url, params={**params, **bad})
    assert (r.status_code, r.json()["code"]) == (400, "bad_param")


def test_the_region_filter_is_for_the_municipality_map_only():
    url, params = ROUTES[0]
    with TestClient(app) as c:
        r = c.get(url, params={**params, "level": "uf", "region": "sul"})
    assert (r.status_code, r.json()["code"]) == (400, "bad_param")


def test_the_crops_of_a_place_are_asked_by_its_states(monkeypatch):
    asked = []
    monkeypatch.setattr(
        monitor.svc,
        "get_place_crops",
        lambda cur, release, ufs: asked.append(ufs) or {"year": 2024, "crops": []},
    )
    url = "/api/v1/monitor/place-crops"
    with TestClient(app) as c:
        assert c.get(url, params={"uf": "pr"}).status_code == 200
        assert c.get(url, params={"region": "sul"}).status_code == 200
        refused = [c.get(url, params=p) for p in ({}, {"uf": "XX"}, {"region": "leste"})]
    assert asked == [["PR"], ["PR", "RS", "SC"]]
    assert [(r.status_code, r.json()["code"]) for r in refused] == [(400, "bad_param")] * 3
