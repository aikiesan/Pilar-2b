"""The map's slow builds must not hold up the rest of the API."""

import inspect

from app.api.v1.endpoints import infrastructure, municipalities
from app.core.response_cache import cache_stats, clear_cache


def test_slow_map_routes_run_off_the_event_loop():
    # An async handler that queries the database blocks every other request on
    # its worker until it ends. FastAPI runs a plain def in a thread.
    assert not inspect.iscoroutinefunction(municipalities.get_municipalities_geojson)
    assert not inspect.iscoroutinefunction(infrastructure.get_infrastructure_layer_geojson)


def test_warming_fills_the_key_the_map_asks_for(client, monkeypatch):
    clear_cache()
    calls = []

    def build(limit, detail, fields):
        calls.append((limit, detail, fields))
        return {"type": "FeatureCollection", "features": []}

    monkeypatch.setattr(municipalities, "_build_municipalities_geojson", build)
    try:
        municipalities.warm_map_geojson()
        r = client.get("/api/v1/municipalities/geojson?fields=map&detail=map")
        assert r.status_code == 200
        assert calls == [(None, "map", "map")]
    finally:
        clear_cache()


def test_only_the_warmed_map_uses_the_map_pool(client, monkeypatch):
    # /geojson takes thousands of limit values. In the map's own pool they would
    # push the warmed payload out, which is what the pool is there to prevent.
    clear_cache()
    monkeypatch.setattr(
        municipalities,
        "_build_municipalities_geojson",
        lambda *_: {"type": "FeatureCollection", "features": []},
    )
    try:
        municipalities.warm_map_geojson()
        for query in ("limit=1", "limit=2", "detail=overview", "detail=map&fields=full"):
            assert client.get(f"/api/v1/municipalities/geojson?{query}").status_code == 200
        assert client.get("/api/v1/municipalities/geojson?detail=map").status_code == 200
        by_pool = cache_stats()["by_pool"]
        assert (by_pool["map"], by_pool["shared"]) == (1, 4)
    finally:
        clear_cache()


def test_a_failed_warm_up_does_not_raise(monkeypatch):
    clear_cache()

    def build(*_):
        raise RuntimeError("database down")

    monkeypatch.setattr(municipalities, "_build_municipalities_geojson", build)
    municipalities.warm_map_geojson()


def test_map_rows_come_in_a_fixed_order():
    # Ties in total_biogas came back shuffled, so every rebuild had a new ETag
    # and browsers downloaded the same 2.5 MB again instead of getting a 304.
    sql = municipalities._geojson_select_sql(False, "geometry_map", 4, has_limit=False)
    assert "NULLS LAST, m.ibge_code" in sql
