"""GET /intermediate-regions/geojson with enrich=true: DB rows carry NUMERIC
columns (Decimal). Production answered 500 until they were encoded.
"""

from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import intermediate_regions
from app.main import app

URL = "/api/v1/intermediate-regions/geojson"
GEOJSON = {
    "type": "FeatureCollection",
    "features": [
        {
            "type": "Feature",
            "properties": {"cd_rgint": "3501", "cd_uf": "35"},
            "geometry": {"type": "Point", "coordinates": [-47.0, -22.9]},
        }
    ],
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(intermediate_regions, "_load_geojson", lambda: GEOJSON)
    monkeypatch.setattr(
        intermediate_regions,
        "_fetch_all_from_db",
        lambda state_code=None: [{"ibge_code": "3501", "total_biogas_m3_year": Decimal("1234.5")}],
    )
    return TestClient(app)


def test_enriched_decimal_rows_serialize(client):
    resp = client.get(URL, params={"enrich": "true"})
    assert resp.status_code == 200
    props = resp.json()["features"][0]["properties"]
    assert props["total_biogas_m3_year"] == 1234.5
    assert "ibge_code" not in props
