"""/municipalities/{ibge}/profile: one request with everything the profile page
needs beyond /metrics and /context (spec section 2).

Absent is not zero: with empty tables every section is None and every flag
false, and the answer is still 200.
"""

from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import municipalities
from app.core.response_cache import clear_cache
from app.main import app
from app.services import municipality_profile as mp

URL = "/api/v1/municipalities/{}/profile"
ITABERA = {"ibge_code": "3521705", "name": "Itaberá", "uf": "SP", "available": {}}


@pytest.fixture
def client(monkeypatch):
    clear_cache()

    @contextmanager
    def fake_db():
        yield object()

    monkeypatch.setattr(municipalities, "get_db", fake_db)
    yield TestClient(app)
    clear_cache()


def _patch_build(monkeypatch, fn):
    monkeypatch.setattr(municipalities, "build_profile", fn)


def test_rejects_non_seven_digit_code(client):
    assert client.get(URL.format("12345")).status_code == 422
    assert client.get(URL.format("35217O5")).status_code == 422


def test_unknown_code_is_404(client, monkeypatch):
    _patch_build(monkeypatch, lambda conn, code, **kw: None)
    assert client.get(URL.format("9999999")).status_code == 404


def test_returns_payload_and_etag(client, monkeypatch):
    _patch_build(monkeypatch, lambda conn, code, **kw: dict(ITABERA, ibge_code=code))
    r = client.get(URL.format("3521705"))
    assert r.status_code == 200
    assert r.json()["name"] == "Itaberá"
    assert "etag" in {k.lower() for k in r.headers}


def test_second_request_is_served_from_cache(client, monkeypatch):
    calls = []

    def build(conn, code, **kw):
        calls.append(code)
        return dict(ITABERA)

    _patch_build(monkeypatch, build)
    client.get(URL.format("3521705"))
    client.get(URL.format("3521705"))
    assert calls == ["3521705"]


def test_build_error_is_500_without_leaking(client, monkeypatch):
    def boom(conn, code, **kw):
        raise RuntimeError("password=secret")

    _patch_build(monkeypatch, boom)
    r = client.get(URL.format("3521705"))
    assert r.status_code == 500
    assert "secret" not in r.text


def test_passes_scope_and_view(client, monkeypatch):
    seen = {}

    def build(conn, code, in_scope, cp2b_view):
        seen.update(in_scope=in_scope, view=cp2b_view)
        return dict(ITABERA)

    _patch_build(monkeypatch, build)
    client.get(URL.format("3521705"))
    assert seen["view"] == "municipality_cp2b_map"
    assert seen["in_scope"]("3521705") is True
    assert seen["in_scope"]("4126306") is False


# ---------- build_profile ----------

ROW = {
    "ibge_code": "3521705",
    "municipality_name": "Itaberá",
    "uf": "SP",
    "immediate_region": "Itapeva",
    "immediate_region_code": "350004",
    "intermediate_region": "Sorocaba",
    "intermediate_region_code": "3502",
    "centroid_lat": -23.9,
    "centroid_lng": -49.1,
}


class Cur:
    def __init__(self, row, view, n4):
        self.row, self.view, self.n4, self.last = row, view, n4, ""

    def execute(self, sql, params=None):
        self.last = sql

    def fetchone(self):
        if "to_regclass" in self.last:
            return {"exists": self.view}
        if "ch4_cp2b_n4_m3_year" in self.last:
            return {"ch4_cp2b_n4_m3_year": self.n4} if self.n4 is not None else None
        return self.row

    def close(self):
        pass


class Conn:
    def __init__(self, cur):
        self.cur = cur

    def cursor(self):
        return self.cur


@pytest.fixture
def empty_sections(monkeypatch):
    monkeypatch.setattr(mp, "load_people", lambda cur, ibge, uf: None)
    monkeypatch.setattr(mp, "load_land", lambda cur, ibge: None)
    monkeypatch.setattr(mp, "load_production", lambda cur, ibge: None)
    monkeypatch.setattr(
        mp,
        "load_place",
        lambda cur, row, in_scope: {
            "centroid": None,
            "nearest_city": None,
            "capital": None,
            "map": None,
            "inset": None,
        },
    )


def _build(row=ROW, view=True, n4=None):
    return mp.build_profile(Conn(Cur(row, view, n4)), "3521705", lambda c: True, "v")


def test_unknown_municipality_is_none(empty_sections):
    assert _build(row=None) is None


def test_empty_tables_give_null_sections_and_false_flags(empty_sections):
    out = _build()
    assert out["ibge_code"] == "3521705" and out["name"] == "Itaberá" and out["uf"] == "SP"
    assert out["regions"] == {
        "immediate": {"code": "350004", "name": "Itapeva"},
        "intermediate": {"code": "3502", "name": "Sorocaba"},
    }
    assert out["people"] is None and out["land"] is None and out["production"] is None
    assert out["available"] == {"people": False, "land": False, "production": False,
                                "energy": False}  # fmt: skip


def test_energy_true_with_n4_and_false_without_view(empty_sections):
    assert _build(n4=10649186.7)["available"]["energy"] is True
    assert _build(n4=0.0)["available"]["energy"] is True  # a modelled zero is a result
    assert _build(view=False, n4=10.0)["available"]["energy"] is False


def test_cached_in_the_place_pool(client, monkeypatch):
    # Per-municipality entries must not compete with the national map for its slots.
    from app.core.response_cache import cache_stats

    _patch_build(monkeypatch, lambda conn, code, **kw: dict(ITABERA))
    assert client.get(URL.format("3521705")).status_code == 200
    assert cache_stats()["by_pool"] == {"shared": 0, "place": 1, "monitor": 0, "map": 0}
