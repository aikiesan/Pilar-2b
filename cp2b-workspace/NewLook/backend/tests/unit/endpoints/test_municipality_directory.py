"""GET /municipalities/directory: the compact list behind the sitemap dates and
the PR 5b region and ranking pages (PR 5a design, section 1).
"""

from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import municipalities
from app.core.response_cache import clear_cache
from app.main import app

URL = "/api/v1/municipalities/directory"
BODY = {"data": [{"ibge_code": "3521705", "name": "Itaberá"}], "updated_through": "2026-11-28"}


@pytest.fixture
def client(monkeypatch):
    clear_cache()

    @contextmanager
    def fake_db():
        yield object()

    monkeypatch.setattr(municipalities, "get_db", fake_db)
    yield TestClient(app)
    clear_cache()


def test_directory_passes_ufs(client, monkeypatch):
    seen = {}

    def fake_build(conn, ufs, cp2b_view):
        seen["ufs"] = ufs
        return BODY

    monkeypatch.setattr(municipalities, "build_directory", fake_build)
    res = client.get(URL, params={"uf": "SP,MG"})
    assert res.status_code == 200
    assert res.json() == BODY
    assert seen["ufs"] == ["MG", "SP"]  # canonical: one cache key per set


def test_directory_rejects_bad_uf(client, monkeypatch):
    monkeypatch.setattr(municipalities, "build_directory", lambda *a, **k: BODY)
    assert client.get(URL, params={"uf": "XX"}).status_code == 422


def test_directory_route_is_not_shadowed(client, monkeypatch):
    calls = []
    monkeypatch.setattr(municipalities, "build_directory", lambda *a, **k: calls.append(a) or BODY)
    assert client.get(URL).status_code == 200
    assert calls and calls[0][1] is None


def test_directory_db_error_is_500(client, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("db down")

    monkeypatch.setattr(municipalities, "build_directory", boom)
    assert client.get(URL).status_code == 500
