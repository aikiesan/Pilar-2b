# OGC API - Features

`/api/v1/ogc` serves the municipal crop areas of the current bbp release to GIS software, read-only. It is on when
the Monitor is (`MONITOR_ENABLED`) and answers 404 otherwise.

## What it claims

[OGC API - Features - Part 1: Core 1.0](https://docs.ogc.org/is/17-069r4/17-069r4.html), these conformance classes and
no other:

| Class | URI |
|---|---|
| Core | `http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core` |
| OpenAPI 3.0 | `http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/oas30` |
| GeoJSON | `http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/geojson` |

Not offered: HTML, GML, other coordinate systems (Part 2), CQL2 filters (Part 3), editing (Part 4).

CI runs the official test suite (ETS ogcapi-features-1.0, version 1.9) on every pull request to `main` and allows no
failure. This is self-testing. It is not OGC certification, which needs a submission to the OGC, so texts should say
"passes the OGC test suite for Part 1: Core", not "OGC certified". The suite skips what it cannot check: Part 2,
boxes with no features, and counts above 10,000.

## Data

One collection per crop. One feature per municipality and year, with the id `<IBGE code>-<year>`.

| Property | Meaning |
|---|---|
| `area_satellite_ha` | Area counted in satellite images (MapBiomas), hectares |
| `area_ibge_ha` | Area declared to IBGE (PAM), hectares |
| `area_ibge_flag` | What SIDRA says of that area: `ok`, `zero` (measured), `not_available` (IBGE's `...`), `suppressed` or `no_record` (IBGE has no row for that municipality, crop and year); null where the release has no flags |
| `area_ibge_preliminary` | IBGE's value for that year is preliminary |
| `ratio_satellite_to_ibge` | bbp's ratio of the two, passed on and never computed here |

A municipality and year without a feature is zero or not reported in both sources. A null `area_ibge_ha` has its reason in
`area_ibge_flag`; a null `area_satellite_ha` means the satellite does not map that crop or year. A null ratio means the areas cannot be
compared; both areas may still be there. A municipality IBGE marks `not_available` is listed with a null
`area_ibge_ha` and that flag; its satellite area is as measured, 0 included.

Collections, pages and features also carry `release_id`, `release_label` and `release_version`.

Outlines are simplified for display, not for measuring. They are in SIRGAS 2000 (EPSG:4674) and served as CRS84
without a change of coordinates, because the published transformation between the two is zero.

Biogas and biomethane plants are left out until the licence questions on the ANEEL and CIBiogás data are settled.

## Use

```bash
BASE=https://<host>/api/v1/ogc
curl "$BASE/collections/soybean/items?year=2024&uf=MT&limit=1000"
curl "$BASE/collections/soybean/items?bbox=-48,-23,-47,-22&datetime=2020-01-01T00:00:00Z/.."
```

`limit` is 100 by default and at most 1,000: one year of Brazil is six pages. Follow the `next` links for more.
`year` and `uf` are this service's own filters, declared in `/api`; an unknown parameter answers 400, as the standard
asks. In QGIS: Layer > Add Layer > Add WFS / OGC API - Features Layer, with the address above.

## Address

The links in the answers carry the address in `OGC_PUBLIC_URL` (in `ecosystem.config.js`), because Apache drops
`/pilar2b` before the request reaches the API. Without it they follow the request, which is right on localhost.

## Tests

- `backend/tests/unit/endpoints/test_ogc_features.py`: links, media types, parameters, errors
- `backend/tests/integration/test_ogc_features_db.py`: the SQL, on a synthetic release that is rolled back
- `tests/ogc/cite/run_features.py`: the official suite, through TEAM Engine
