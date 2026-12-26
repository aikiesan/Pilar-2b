"""GET /municipalities/regions/{code}/map: the immediate region's map, framed on
all its municipalities (PR 5b design, section 5.1).
"""

from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import municipalities
from app.core.response_cache import clear_cache
from app.main import app

URL = "/api/v1/municipalities/regions/{}/map"
BODY = {"region": {"code": "350004", "name": "Itapeva", "uf": "SP"}, "map": {"members": []}}


@pytest.fixture
def client(monkeypatch):
    clear_cache()

    @contextmanager
    def fake_db():
        yield object()

    monkeypatch.setattr(municipalities, "get_db", fake_db)
    yield TestClient(app)
    clear_cache()


@pytest.mark.parametrize("code", ["35000", "abcdef", "3500041"])
def test_bad_code_422(client, code):
    assert client.get(URL.format(code)).status_code == 422


def test_out_of_scope_404(client, monkeypatch):
    monkeypatch.setattr(municipalities, "build_region_map", lambda conn, code: BODY)
    assert client.get(URL.format("410001")).status_code == 404


def test_unknown_region_404(client, monkeypatch):
    monkeypatch.setattr(municipalities, "build_region_map", lambda conn, code: None)
    assert client.get(URL.format("359999")).status_code == 404


def test_returns_body_and_caches(client, monkeypatch):
    calls = []

    def fake_build(conn, code):
        calls.append(code)
        return BODY

    monkeypatch.setattr(municipalities, "build_region_map", fake_build)
    for _ in range(2):
        res = client.get(URL.format("350004"))
        assert res.status_code == 200
        assert res.json() == BODY
    assert calls == ["350004"]


def test_cached_in_the_place_pool(client, monkeypatch):
    # Per-region entries must not compete with the national map for its slots.
    from app.core.response_cache import cache_stats

    monkeypatch.setattr(municipalities, "build_region_map", lambda conn, code: BODY)
    assert client.get(URL.format("350004")).status_code == 200
    assert cache_stats()["by_pool"] == {"shared": 0, "place": 1, "monitor": 0, "map": 0}
