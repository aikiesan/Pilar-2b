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
def sql():
    """What the endpoint itself runs, and when the connection goes back."""
    return []


@pytest.fixture
def client(monkeypatch, seen, sql):
    class Cursor:
        def execute(self, statement, params=None):
            sql.append(statement)

    class Conn:
        @contextmanager
        def cursor(self):
            yield Cursor()

    @contextmanager
    def connection():
        yield Conn()
        sql.append("given back")

    def items(cur, rel, crop, q):
        seen.append(q)
        return [FEATURE] * min(q.limit, max(0, 25 - q.offset)), 25

    monkeypatch.setattr(settings, "MONITOR_ENABLED", True)
    monkeypatch.setattr(ep, "monitor_connection", connection)
    monkeypatch.setattr(
        ep, "resolve_release", lambda cur, r: {"release_id": 7, "label": "R7", "version": "0.2.0"}
    )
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


def test_prev_from_past_the_end_goes_to_the_last_page_with_features(client):
    body = client.get(ITEMS, params={"limit": 10, "offset": 90000}).json()
    assert body["features"] == [] and "next" not in _links(body)
    last = client.get(_links(body)["prev"]["href"]).json()
    assert last["numberReturned"] == 10


def test_no_prev_where_nothing_matches(client, monkeypatch):
    monkeypatch.setattr(ep.ogc, "get_items", lambda cur, rel, crop, q: ([], 0))
    assert "prev" not in _links(client.get(ITEMS, params={"offset": 10}).json())


def test_a_page_reads_one_snapshot_and_is_written_after_the_connection_goes_back(
    client, sql, monkeypatch
):
    dumps = ep.json.dumps

    def spy(*args, **kwargs):
        sql.append("written")
        return dumps(*args, **kwargs)

    monkeypatch.setattr(ep.json, "dumps", spy)
    assert client.get(ITEMS).status_code == 200
    assert sql == [
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ",
        "given back",
        "written",
    ]


def test_a_collection_without_outlines_gives_no_spatial_extent(client, monkeypatch):
    monkeypatch.setattr(
        ep.ogc, "summary", lambda cur, rel: {"crops": {"soybean": [1985, 2024]}, "bbox": None}
    )
    extent = client.get(f"{ROOT}/collections/soybean").json()["extent"]
    assert "spatial" not in extent and "temporal" in extent


def test_links_use_the_configured_public_address(client, monkeypatch):
    # Apache drops /pilar2b before the API sees the path, so the request alone cannot tell it.
    base = "https://example.org/pilar2b/api/v1/ogc"
    monkeypatch.setattr(settings, "OGC_PUBLIC_URL", base + "/")
    assert _links(client.get(ROOT).json())["self"]["href"] == base
    page = _links(client.get(ITEMS, params={"limit": 10}).json())
    assert page["next"]["href"].startswith(f"{base}/collections/soybean/items?")
    assert client.get(f"{ROOT}/api").json()["servers"] == [{"url": base}]


def test_links_follow_the_public_address(client):
    r = client.get(ROOT, headers={"host": "example.org"})
    assert _links(r.json())["self"]["href"] == f"http://example.org{ROOT}"


@pytest.mark.parametrize(
    "path", ["/collections", "/collections/soybean", "/collections/soybean/items", None]
)
def test_answers_with_data_name_their_release(client, path):
    body = client.get(f"{ITEMS}/1-2024" if path is None else ROOT + path).json()
    assert (body["release_id"], body["release_label"], body["release_version"]) == (
        7,
        "R7",
        "0.2.0",
    )


def test_the_api_definition_declares_the_release_fields(client):
    schemas = client.get(f"{ROOT}/api").json()["components"]["schemas"]
    for name in ("collections", "collection", "featureCollection", "feature"):
        assert {"release_id", "release_label", "release_version"} <= set(
            schemas[name]["properties"]
        )


def test_the_api_definition_declares_the_sidra_flag(client):
    schemas = client.get(f"{ROOT}/api").json()["components"]["schemas"]
    flag = schemas["feature"]["properties"]["properties"]["properties"]["area_ibge_flag"]
    assert flag["type"] == "string" and flag["nullable"] is True
    assert "not_available" in flag["description"]


def test_the_collection_explains_a_null_declared_area(client):
    text = client.get(f"{ROOT}/collections/soybean").json()["description"]
    for word in ("area_ibge_flag", "not_available", "no_record"):
        assert word in text
