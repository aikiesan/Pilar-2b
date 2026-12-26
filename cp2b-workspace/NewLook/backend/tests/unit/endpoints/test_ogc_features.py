"""OGC API Features endpoints: links, media types, parameters and errors, no database."""

from contextlib import contextmanager
from datetime import datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import ogc as ep
from app.core.config import settings
from app.main import app

ROOT = "/api/v1/ogc"
ITEMS = f"{ROOT}/collections/soybean/items"
CONF = "http://www.opengis.net/spec/ogcapi-features-1/1.0/conf"
FEATURE = {"type": "Feature", "id": "1-2024", "geometry": None, "properties": {}}


@pytest.fixture
def seen():
    return []


@pytest.fixture
def client(monkeypatch, seen):
    class Conn:
        @contextmanager
        def cursor(self):
            yield object()

    @contextmanager
    def connection():
        yield Conn()

    def items(cur, rel, crop, q):
        seen.append(q)
        return [FEATURE] * min(q.limit, max(0, 25 - q.offset)), 25

    monkeypatch.setattr(settings, "MONITOR_ENABLED", True)
    monkeypatch.setattr(ep, "monitor_connection", connection)
    monkeypatch.setattr(ep, "resolve_release", lambda cur, r: {"release_id": 7, "label": "R7"})
    monkeypatch.setattr(
        ep.ogc,
        "summary",
        lambda cur, rel: {"crops": {"soybean": [1985, 2024]}, "bbox": [-74.0, -34.0, -28.0, 6.0]},
    )
    monkeypatch.setattr(ep.ogc, "get_items", items)
    monkeypatch.setattr(
        ep.ogc, "get_item", lambda cur, rel, crop, fid: FEATURE if fid == "1-2024" else None
    )
    with TestClient(app) as c:
        yield c


def _links(body):
    return {link["rel"]: link for link in body["links"]}


def test_off_with_the_monitor(client, monkeypatch):
    monkeypatch.setattr(settings, "MONITOR_ENABLED", False)
    assert client.get(ROOT).status_code == 404


@pytest.mark.parametrize("path", [ROOT, f"{ROOT}/"])
def test_landing_page_links_work(client, path):
    links = _links(client.get(path, follow_redirects=False).json())
    assert {"self", "service-desc", "conformance", "data"} <= links.keys()
    for link in links.values():
        r = client.get(link["href"])
        assert r.status_code == 200
        assert r.headers["content-type"] == link["type"]


def test_claims_only_the_three_classes_it_meets(client):
    assert client.get(f"{ROOT}/conformance").json() == {
        "conformsTo": [f"{CONF}/core", f"{CONF}/oas30", f"{CONF}/geojson"]
    }


def test_collection_has_extent_licence_and_items_link(client):
    body = client.get(f"{ROOT}/collections").json()
    (c,) = body["collections"]
    assert c == client.get(f"{ROOT}/collections/soybean").json()
    assert c["id"] == "soybean"
    assert c["extent"]["spatial"]["bbox"] == [[-74.0, -34.0, -28.0, 6.0]]
    assert c["extent"]["temporal"]["interval"] == [["1985-01-01T00:00:00Z", "2024-12-31T23:59:59Z"]]
    links = _links(c)
    assert links["items"]["type"] == "application/geo+json"
    assert links["license"]["href"].startswith("https://creativecommons.org/")
    assert "R7" in c["description"]


def test_items_page_forward_and_back_with_the_filters_kept(client):
    r = client.get(ITEMS, params={"limit": 10, "year": 2024})
    assert r.headers["content-type"] == "application/geo+json"
    body = r.json()
    assert (body["type"], body["numberMatched"], body["numberReturned"]) == (
        "FeatureCollection",
        25,
        10,
    )
    datetime.fromisoformat(body["timeStamp"].replace("Z", "+00:00"))
    pages = 1
    while "next" in _links(body):
        assert "year=2024" in _links(body)["next"]["href"]
        body = client.get(_links(body)["next"]["href"]).json()
        pages += 1
    assert (pages, body["numberReturned"]) == (3, 5)
    assert "prev" in _links(body)


def test_a_limit_over_the_maximum_is_lowered_not_refused(client, seen):
    assert client.get(ITEMS, params={"limit": 999999}).status_code == 200
    assert seen[-1].limit == ep.ogc.MAX_LIMIT


@pytest.mark.parametrize(
    "query",
    [
        "limit=0", "limit=-1", "limit=x", "offset=-1", "offset=99999999999999999999",
        "bbox=1,2,3", "bbox=1,2,3,x", "bbox=nan,0,1,1", "bbox=0,5,1,4", "bbox=-200,0,1,1",
        "datetime=2024", "datetime=2024-13-01T00:00:00Z", "datetime=../..", "datetime=",
        "datetime=2024-01-01T00:00:00Z/2023-01-01T00:00:00Z",
        "year=x", "uf=XX", "crop=soybean", "bbox-crs=x", "limit=1&limit=2",
    ],
)  # fmt: skip
def test_bad_parameters_are_400_with_a_reason(client, query):
    r = client.get(f"{ITEMS}?{query}")
    assert r.status_code == 400
    assert r.json()["code"] == "InvalidParameterValue" and r.json()["description"]


@pytest.mark.parametrize("path", ["", "/api", "/conformance", "/collections", "/collections/soybean", "/collections/soybean/items/1-2024"])  # fmt: skip
def test_unknown_parameters_are_400_everywhere(client, path):
    assert client.get(f"{ROOT}{path}?nope=1").status_code == 400


@pytest.mark.parametrize(
    "path", ["beans", "beans/items", "beans/items/1-2024", "soybean/items/9-2024"]
)
def test_unknown_resources_are_404(client, path):
    r = client.get(f"{ROOT}/collections/{path}")
    assert (r.status_code, r.json()["code"]) == (404, "NotFound")


def test_a_feature_links_to_itself_and_its_collection(client):
    r = client.get(f"{ITEMS}/1-2024")
    assert r.headers["content-type"] == "application/geo+json"
    assert {"self", "collection"} <= _links(r.json()).keys()


def test_numeric_columns_are_json_numbers(client, monkeypatch):
    feature = {**FEATURE, "properties": {"area_ibge_ha": Decimal("12.5"), "name": "São"}}
    monkeypatch.setattr(ep.ogc, "get_item", lambda *a: feature)
    r = client.get(f"{ITEMS}/1-2024")
    assert r.json()["properties"] == {"area_ibge_ha": 12.5, "name": "São"}


def test_api_definition_declares_every_parameter_the_service_takes(client):
    r = client.get(f"{ROOT}/api")
    assert r.headers["content-type"] == "application/vnd.oai.openapi+json;version=3.0"
    body = r.json()
    assert body["openapi"].startswith("3.0")
    names = {
        body["components"]["parameters"][p["$ref"].rsplit("/", 1)[1]]["name"]
        for p in body["paths"]["/collections/{collectionId}/items"]["get"]["parameters"]
    }
    assert names == {"collectionId", *ep.ogc.ITEM_PARAMS}


def test_api_definition_has_no_empty_required_list(client):
    # OpenAPI 3.0 forbids one, and the official suite does not notice.
    assert '"required":[]' not in client.get(f"{ROOT}/api").text


def test_links_follow_the_public_address(client):
    r = client.get(ROOT, headers={"host": "example.org"})
    assert _links(r.json())["self"]["href"] == f"http://example.org{ROOT}"
