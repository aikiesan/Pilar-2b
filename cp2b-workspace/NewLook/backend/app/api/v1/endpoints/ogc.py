"""OGC API - Features, Part 1: Core. Read-only, current bbp release.

Meets the conformance classes Core, OpenAPI 3.0 and GeoJSON, and no other:
no HTML pages, no other coordinate systems (Part 2), no CQL2 filters (Part 3),
no editing. Behind MONITOR_ENABLED, like the Monitor whose data it serves.

The service is described by its own OpenAPI document (/api): the one FastAPI
writes is 3.1, is off in production and covers the whole platform.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Callable, Iterable, Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.core.config import settings
from app.core.json_default import json_default
from app.core.monitor_db import monitor_connection
from app.services import ogc_features as ogc
from app.services.monitor_service import MonitorError, envelope, resolve_release

JSON = "application/json"
GEOJSON = "application/geo+json"
OPENAPI = "application/vnd.oai.openapi+json;version=3.0"
CRS84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84"
GREGORIAN = "http://www.opengis.net/def/uom/ISO-8601/0/Gregorian"
CONFORMANCE = [
    f"http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/{name}"
    for name in ("core", "oas30", "geojson")
]
LICENCE = "https://creativecommons.org/licenses/by-nc/4.0/"
TITLE = "PILAR-2b: municipal crop areas of Brazil"
ABOUT = (
    "Crop area of each Brazilian municipality and year from two sources: counted in satellite "
    "images (MapBiomas) and declared to IBGE (PAM), with the ratio of the two."
)
CROP_NAMES = {
    "sugarcane": "Sugarcane",
    "soybean": "Soybean",
    "corn_1st": "Maize, first season",
    "corn_2nd": "Maize, second season",
    "cotton": "Cotton",
    "coffee": "Coffee",
    "citrus": "Citrus",
    "rice": "Rice",
}


def _enabled() -> None:
    if not settings.MONITOR_ENABLED:
        raise HTTPException(status_code=404, detail="Not Found")


router = APIRouter(dependencies=[Depends(_enabled)])


class _NotFound(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def _reply(body: dict, media_type: str = JSON, status: int = 200) -> Response:
    content = json.dumps(
        body, default=json_default, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    ).encode("utf-8")
    headers = {"Cache-Control": "public, max-age=60"} if status == 200 else None
    return Response(content, status_code=status, media_type=media_type, headers=headers)


def _error(status: int, code: str, description: str) -> Response:
    return _reply({"code": code, "description": description}, status=status)


def _root(request: Request) -> str:
    """The service's public address: the configured one, or as the request has it."""
    if settings.OGC_PUBLIC_URL:
        return settings.OGC_PUBLIC_URL.rstrip("/")
    path = request.url.path
    return f"{request.url.scheme}://{request.url.netloc}{path[: path.index('/ogc') + 4]}"


def _link(href: str, rel: str, media_type: str, title: str) -> dict:
    return {"href": href, "rel": rel, "type": media_type, "title": title}


def _params(request: Request, known: Iterable[str] = ()) -> dict[str, str]:
    """The query parameters. The standard asks for 400 on one the API does not define."""
    known = tuple(known)
    out: dict[str, str] = {}
    for name, value in request.query_params.multi_items():
        if name not in known:
            offered = f"; this resource takes {', '.join(known)}" if known else ""
            raise ogc.BadParameter(f"unknown parameter {name}{offered}")
        if name in out:
            raise ogc.BadParameter(f"{name} is given more than once")
        out[name] = value
    return out


def _answer(build: Callable[[], Response]) -> Response:
    try:
        return build()
    except ogc.BadParameter as e:
        return _error(400, "InvalidParameterValue", e.message)
    except _NotFound as e:
        return _error(404, "NotFound", e.message)
    except MonitorError as e:  # no release loaded, or its rows are not published
        return _error(e.status, "NotFound" if e.status == 404 else e.code, e.message)


def _with_data(build: Callable) -> Response:
    """The reply `build(cur, rel, summary)` describes, (body, media type), on the current release.

    One snapshot for all its queries, so a release loaded meanwhile is never mixed in. The JSON is
    written once the connection is back in the pool, which the Monitor shares.
    """
    with monitor_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            rel = resolve_release(cur, None)
            body, media_type = build(cur, rel, ogc.summary(cur, rel))
    return _reply(body, media_type)


def _require(crop: str, summary: dict) -> None:
    if crop not in summary["crops"]:
        raise _NotFound("no such collection")


def _collection(root: str, crop: str, rel: dict, summary: dict) -> dict:
    first, last = summary["crops"][crop]
    spatial = {"spatial": {"bbox": [summary["bbox"]], "crs": CRS84}} if summary["bbox"] else {}
    href = f"{root}/collections/{crop}"
    return {
        **envelope(rel),
        "id": crop,
        "title": f"{CROP_NAMES.get(crop, crop)}: area by municipality and year",
        "description": (
            f"{ABOUT} One feature per municipality and year; where there is none, both "
            "areas are zero or not reported. area_ibge_flag says why area_ibge_ha is null: "
            "not_available means IBGE publishes no value for it, suppressed means IBGE "
            "withholds it, and no_record means IBGE has no row for that municipality, crop and "
            "year. None of them is a zero, which is served as 0 with the flag zero. The flag is "
            "null in a release without flags. A null area_satellite_ha means the satellite does "
            "not map that crop or year. A null ratio means the two areas cannot be compared. "
            f"Release {rel['release_id']}, version {rel['version']} "
            f"({rel['label']})."
        ),
        "attribution": "PILAR-2b (UNICAMP), from MapBiomas and IBGE (PAM)",
        "itemType": "feature",
        "extent": {
            **spatial,
            "temporal": {
                "interval": [[f"{first:04d}-01-01T00:00:00Z", f"{last:04d}-12-31T23:59:59Z"]],
                "trs": GREGORIAN,
            },
        },
        "crs": [CRS84],
        "links": [
            _link(href, "self", JSON, "This collection"),
            _link(f"{href}/items", "items", GEOJSON, "The features, as GeoJSON"),
            _link(LICENCE, "license", "text/html", "CC BY-NC 4.0"),
        ],
    }


@router.get("", include_in_schema=False)
@router.get("/", include_in_schema=False)
def landing(request: Request):
    def build():
        _params(request)
        root = _root(request)
        return _reply(
            {
                "title": TITLE,
                "description": ABOUT,
                "links": [
                    _link(root, "self", JSON, "This document"),
                    _link(f"{root}/api", "service-desc", OPENAPI, "The API definition"),
                    _link(f"{root}/conformance", "conformance", JSON, "Conformance classes"),
                    _link(f"{root}/collections", "data", JSON, "The collections, one per crop"),
                ],
            }
        )

    return _answer(build)


@router.get("/conformance", include_in_schema=False)
def conformance(request: Request):
    def build():
        _params(request)
        return _reply({"conformsTo": CONFORMANCE})

    return _answer(build)


@router.get("/collections", include_in_schema=False)
def collections(request: Request):
    def build():
        _params(request)
        root = _root(request)
        return _with_data(
            lambda cur, rel, summary: (
                {
                    **envelope(rel),
                    "links": [_link(f"{root}/collections", "self", JSON, "This document")],
                    "collections": [_collection(root, c, rel, summary) for c in summary["crops"]],
                },
                JSON,
            )
        )

    return _answer(build)


@router.get("/collections/{crop}", include_in_schema=False)
def collection(request: Request, crop: str):
    def build():
        _params(request)

        def reply(cur, rel, summary):
            _require(crop, summary)
            return _collection(_root(request), crop, rel, summary), JSON

        return _with_data(reply)

    return _answer(build)


@router.get("/collections/{crop}/items", include_in_schema=False)
def items(request: Request, crop: str):
    def build():
        params = _params(request, ogc.ITEM_PARAMS)
        q = ogc.parse_items_query(params)
        root = _root(request)
        href = f"{root}/collections/{crop}/items"

        def page(offset: Optional[int]) -> str:
            kept = {k: v for k, v in params.items() if k != "offset"}
            if offset:
                kept["offset"] = str(offset)
            return f"{href}?{urlencode(kept)}" if kept else href

        def reply(cur, rel, summary):
            _require(crop, summary)
            features, matched = ogc.get_items(cur, rel, crop, q)
            links = [
                _link(page(q.offset), "self", GEOJSON, "This page"),
                _link(f"{root}/collections/{crop}", "collection", JSON, "The collection"),
            ]
            if q.offset + len(features) < matched and features:
                links.append(_link(page(q.offset + len(features)), "next", GEOJSON, "Next page"))
            if q.offset and matched:
                # From past the end, back to the last features there are.
                back = max(0, min(q.offset, matched) - q.limit)
                links.append(_link(page(back), "prev", GEOJSON, "Previous page"))
            return (
                {
                    "type": "FeatureCollection",
                    **envelope(rel),
                    "numberMatched": matched,
                    "numberReturned": len(features),
                    "timeStamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "links": links,
                    "features": features,
                },
                GEOJSON,
            )

        return _with_data(reply)

    return _answer(build)


@router.get("/collections/{crop}/items/{feature_id}", include_in_schema=False)
def item(request: Request, crop: str, feature_id: str):
    def build():
        _params(request)
        up = f"{_root(request)}/collections/{crop}"

        def reply(cur, rel, summary):
            _require(crop, summary)
            feature = ogc.get_item(cur, rel, crop, feature_id)
            if feature is None:
                raise _NotFound("no such feature")
            links = [
                _link(f"{up}/items/{feature['id']}", "self", GEOJSON, "This feature"),
                _link(up, "collection", JSON, "The collection"),
            ]
            return {**feature, **envelope(rel), "links": links}, GEOJSON

        return _with_data(reply)

    return _answer(build)


@router.get("/api", include_in_schema=False)
def api_definition(request: Request):
    def build():
        _params(request)
        return _with_data(
            lambda cur, rel, summary: (
                _openapi(_root(request), list(summary["crops"])),
                OPENAPI,
            )
        )

    return _answer(build)


def _openapi(root: str, crops: list[str]) -> dict:
    """The API definition, OpenAPI 3.0."""

    def ref(kind: str, name: str) -> dict:
        return {"$ref": f"#/components/{kind}/{name}"}

    def operation(
        op_id: str, summary: str, schema: str, media_type: str = JSON, params: tuple = ()
    ) -> dict:
        errors = {"400": "BadRequest", "500": "ServerError"}
        if "collectionId" in params:
            errors["404"] = "NotFound"
        return {
            "get": {
                "operationId": op_id,
                "summary": summary,
                "tags": ["Features" if media_type == GEOJSON else "Capabilities"],
                "parameters": [ref("parameters", p) for p in params],
                "responses": {
                    "200": {
                        "description": summary,
                        "content": {media_type: {"schema": ref("schemas", schema)}},
                    },
                    **{code: ref("responses", name) for code, name in errors.items()},
                },
            }
        }

    def query(name: str, description: str, schema: dict, **more) -> dict:
        return {
            "name": name,
            "in": "query",
            "description": description,
            "required": False,
            "schema": schema,
            "style": "form",
            "explode": False,
            **more,
        }

    def path(name: str, description: str, schema: dict) -> dict:
        return {
            "name": name,
            "in": "path",
            "description": description,
            "required": True,
            "schema": schema,
        }

    def error(description: str) -> dict:
        return {
            "description": description,
            "content": {JSON: {"schema": ref("schemas", "exception")}},
        }

    text, whole = {"type": "string"}, {"type": "integer"}
    links = {"type": "array", "items": ref("schemas", "link")}
    number_or_null = {"type": "number", "nullable": True}
    release = {
        "release_id": {**whole, "description": "The bbp release the data come from"},
        "release_label": text,
        "release_version": {**text, "description": "Version of the pipeline that made the release"},
    }

    def obj(required: list[str], **properties) -> dict:
        schema = {"type": "object", "properties": properties}
        return {**schema, "required": required} if required else schema

    feature_parts = {
        "type": {"type": "string", "enum": ["Feature"]},
        "id": text,
        "geometry": {"type": "object", "nullable": True},
        "properties": obj(
            ["municipality_code", "crop", "year"],
            municipality_code={**text, "description": "IBGE code, seven digits"},
            municipality_name=text,
            uf={**text, "description": "State, two letters"},
            crop=text,
            year=whole,
            area_satellite_ha={**number_or_null, "description": "MapBiomas, hectares"},
            area_ibge_ha={**number_or_null, "description": "IBGE PAM, declared, hectares"},
            area_ibge_flag={
                **text,
                "nullable": True,
                "description": "What IBGE's SIDRA says of the declared area: ok, zero (a measured "
                "zero), not_available (IBGE has no value to give), not_applicable, suppressed or "
                "no_record (IBGE has no row for that municipality, crop and year)",
            },
            area_ibge_preliminary={"type": "boolean"},
            ratio_satellite_to_ibge={
                **number_or_null,
                "description": "Null where the two areas cannot be compared",
            },
        ),
        "links": links,
    }
    crop = ("collectionId",)
    return {
        "openapi": "3.0.3",
        "info": {
            "title": TITLE,
            "description": ABOUT,
            "version": "1.0.0",
            "license": {"name": "CC BY-NC 4.0", "url": LICENCE},
        },
        "servers": [{"url": root}],
        "tags": [{"name": "Capabilities"}, {"name": "Features"}],
        "paths": {
            "/": operation("getLandingPage", "Landing page", "landingPage"),
            "/api": operation("getApi", "This API definition", "apiDefinition", OPENAPI),
            "/conformance": operation(
                "getConformance", "Conformance classes the service meets", "confClasses"
            ),
            "/collections": operation(
                "getCollections", "The collections, one per crop", "collections"
            ),
            "/collections/{collectionId}": operation(
                "describeCollection", "One collection", "collection", params=crop
            ),
            "/collections/{collectionId}/items": operation(
                "getFeatures",
                "Features of a collection, newest year first",
                "featureCollection",
                GEOJSON,
                crop + ogc.ITEM_PARAMS,
            ),
            "/collections/{collectionId}/items/{featureId}": operation(
                "getFeature", "One feature", "feature", GEOJSON, crop + ("featureId",)
            ),
        },
        "components": {
            "parameters": {
                "collectionId": path("collectionId", "The crop", {**text, "enum": crops}),
                "featureId": path("featureId", "IBGE code and year, such as 3543402-2024", text),
                "bbox": query(
                    "bbox",
                    "Only features that touch this box: west, south, east, north in degrees "
                    "(CRS84). With six numbers, the two heights are ignored.",
                    {"type": "array", "minItems": 4, "maxItems": 6, "items": {"type": "number"}},
                ),
                "datetime": query(
                    "datetime",
                    "Only features whose year touches this date-time (RFC 3339) or interval, "
                    "such as 2020-01-01T00:00:00Z/.. for 2020 on.",
                    text,
                ),
                "limit": query(
                    "limit",
                    "Features in a page.",
                    {
                        **whole,
                        "minimum": 1,
                        "maximum": ogc.MAX_LIMIT,
                        "default": ogc.DEFAULT_LIMIT,
                    },
                ),
                "offset": query(
                    "offset",
                    "Features to skip. The next and prev links set it.",
                    {**whole, "minimum": 0, "maximum": ogc.MAX_OFFSET, "default": 0},
                ),
                "year": query("year", "Only this year.", {**whole, "minimum": 1, "maximum": 9999}),
                "uf": query("uf", "Only this state.", {**text, "enum": list(ogc.UFS)}),
            },
            "responses": {
                "BadRequest": error("A parameter is unknown or has an invalid value."),
                "NotFound": error("No such collection or feature."),
                "ServerError": error("The server failed."),
            },
            "schemas": {
                "link": obj(["href", "rel"], href=text, rel=text, type=text, title=text),
                "exception": obj(["code"], code=text, description=text),
                "landingPage": obj(["links"], title=text, description=text, links=links),
                "apiDefinition": {"type": "object"},
                "confClasses": obj(["conformsTo"], conformsTo={"type": "array", "items": text}),
                "extent": obj(
                    [],
                    spatial=obj(
                        [],
                        bbox={
                            "type": "array",
                            "minItems": 1,
                            "items": {
                                "type": "array",
                                "minItems": 4,
                                "maxItems": 6,
                                "items": {"type": "number"},
                            },
                        },
                        crs={**text, "enum": [CRS84]},
                    ),
                    temporal=obj(
                        [],
                        interval={
                            "type": "array",
                            "minItems": 1,
                            "items": {
                                "type": "array",
                                "minItems": 2,
                                "maxItems": 2,
                                "items": {**text, "format": "date-time", "nullable": True},
                            },
                        },
                        trs={**text, "enum": [GREGORIAN]},
                    ),
                ),
                "collection": obj(
                    ["id", "links"],
                    **release,
                    id=text,
                    title=text,
                    description=text,
                    attribution=text,
                    itemType=text,
                    extent=ref("schemas", "extent"),
                    crs={"type": "array", "items": text},
                    links=links,
                ),
                "collections": obj(
                    ["links", "collections"],
                    **release,
                    links=links,
                    collections={"type": "array", "items": ref("schemas", "collection")},
                ),
                "feature": obj(["type", "geometry", "properties"], **feature_parts, **release),
                "featureCollection": obj(
                    ["type", "features"],
                    **release,
                    type={"type": "string", "enum": ["FeatureCollection"]},
                    features={"type": "array", "items": ref("schemas", "feature")},
                    links=links,
                    timeStamp={**text, "format": "date-time"},
                    numberMatched={**whole, "minimum": 0},
                    numberReturned={**whole, "minimum": 0},
                ),
            },
        },
    }
