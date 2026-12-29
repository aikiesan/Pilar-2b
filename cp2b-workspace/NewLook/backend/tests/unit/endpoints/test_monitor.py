"""Biomass Monitor endpoints: the flag, the error shape and the CSV download."""

from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import monitor as ep
from app.core.config import settings
from app.core.response_cache import clear_cache
from app.main import app
from app.services.monitor_service import MonitorError

REL = {"release_id": 2, "label": "SYNTHETIC B", "version": "0.1.0", "is_current": True}


@pytest.fixture(autouse=True)
def _monitor(monkeypatch):
    clear_cache()

    class Conn:
        @contextmanager
        def cursor(self):
            yield object()

    @contextmanager
    def fake_connection():
        yield Conn()

    monkeypatch.setattr(settings, "MONITOR_ENABLED", True)
    monkeypatch.setattr(ep, "monitor_connection", fake_connection)
    monkeypatch.setattr(ep.svc, "resolve_release", lambda cur, r: REL)
    yield
    clear_cache()


def test_flag_off_hides_every_route(monkeypatch):
    monkeypatch.setattr(settings, "MONITOR_ENABLED", False)
    with TestClient(app) as c:
        assert c.get("/api/v1/monitor/releases").status_code == 404


def test_error_is_code_and_message(monkeypatch):
    def boom(cur, release):
        raise MonitorError(404, "not_in_release", "residue is not in this release")

    monkeypatch.setattr(ep.svc, "get_crops", boom)
    with TestClient(app) as c:
        r = c.get("/api/v1/monitor/crops")
    assert r.status_code == 404
    assert r.json() == {"code": "not_in_release", "message": "residue is not in this release"}


def test_json_is_cached_with_etag(monkeypatch):
    calls = []

    def crops(cur, release):
        calls.append(1)
        return {"release_id": 2, "release_label": "SYNTHETIC B", "crops": []}

    monkeypatch.setattr(ep.svc, "get_crops", crops)
    with TestClient(app) as c:
        a = c.get("/api/v1/monitor/crops")
        b = c.get("/api/v1/monitor/crops", headers={"If-None-Match": a.headers["etag"]})
    assert (a.status_code, b.status_code, len(calls)) == (200, 304, 1)


def test_csv_download(monkeypatch):
    payload = {
        "release_id": 2,
        "crop": "soybean",
        "level": "uf",
        "code": "SP",
        "metric": "area",
        "unit": "ha",
        "spatial_unit": "uf",
        "series": [],
        "harvested": None,
        "ratio": None,
    }
    monkeypatch.setattr(ep.svc, "get_timeseries", lambda cur, *a: payload)
    with TestClient(app) as c:
        r = c.get("/api/v1/monitor/timeseries?crop=soybean&level=uf&code=SP&metric=area&format=csv")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/csv")
    assert 'filename="monitor_timeseries_r2.csv"' in r.headers["content-disposition"]
    assert r.text.startswith("release_id,crop,level,code,metric,")


def test_csv_only_where_offered():
    with TestClient(app) as c:
        r = c.get("/api/v1/monitor/checks?format=csv")
    assert r.status_code == 400
    assert r.json() == {"code": "bad_param", "message": "format=csv is not offered on this route"}


def test_cache_key_values_are_encoded(monkeypatch):
    """A value holding & or = must not share a cache entry with real parameters."""
    seen = []

    def fake_cached(request, key, build, **kw):
        seen.append(key)
        return ep.Response(content=b"{}", media_type="application/json")

    monkeypatch.setattr(ep, "cached_json_response", fake_cached)
    req = type("R", (), {"query_params": {}})()
    ep._serve(req, "areas", None, {"parent": "SP&q=Sao"}, lambda cur: {})
    ep._serve(req, "areas", None, {"parent": "SP", "q": "Sao"}, lambda cur: {})
    assert seen[0] != seen[1]
    assert seen[0] == "monitor:areas:parent=SP%26q%3DSao:r2"
