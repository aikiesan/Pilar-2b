# Biomass Monitor API contract (v0.4)

Status: **v0.4, 2026-12-07.** Implemented in `backend/app/api/v1/endpoints/monitor.py` and
`backend/app/services/monitor_service.py`, behind `MONITOR_ENABLED` (every route answers 404 while it is off). The
frontend builds against this file. A change here means a new version number, regenerated fixtures
(`backend/scripts/monitor_capture_fixtures.py`) and a note in the frontend PR.

Changes from v0.3: the page is map-first. New routes `/geometry` and `/map`; class breaks come from the server
(`breaks`, `classing`, `breaks_source`); geometry is EPSG:4674; a municipality with no bbp row is `null`
("zero or not reported").

Changes from v0.2: `note_key` gains `not_in_release`; CSV is offered on `/timeseries` and `/coverage` only; a
non-current release answers `not_in_release` until bbp publishes `v_<table>_all` views; `preliminary` marks PAM
points only.

Scope follows `MONITOR_PLAN.md` §0: **biomass only.** No route returns methane, N1 or factor-envelope values, even
though `bbp.v_n1_municipal` holds them. From that view the Monitor reads only `production_t`, `variant` and
`yield_source`. Plants: **name, coordinates, family and status only** (§0a).

## Conventions

- **Base:** `/api/v1/monitor`. Production: `https://cp2b.unicamp.br/pilar2b/api/v1/monitor`.
- **Every response** carries `release_id` (int) and `release_label` (string).
- **`release` param:** a `release_id`. Omitted means the current release (`bbp.release.is_current`). The response
  always says which release it used. bbp's `v_*` views hold the current release only, so another release reads
  `bbp.v_<table>_all` when bbp publishes it and answers `404 not_in_release` until then.
- **Database:** the API connects as `pilar_reader` (`MONITOR_DATABASE_URL`, falling back to `DATABASE_URL`) and
  every transaction is opened read-only.
- **Codes are strings:** IBGE geocodes (`"3550308"`), UF letters (`"SP"`), rgint codes (`"3501"`), and Brazil
  `"BR"`.
- **Levels:** `brazil | uf | rgint | municipality`.
- **Sources:** `mapbiomas | pam`. They are never merged and never summed together.
- **Provenance:** every value row carries `source`, `unit`, `spatial_unit` and `rule`. Values are passed through
  from bbp **unchanged**: same number, same unit as bbp. The frontend may only format and convert units.
- **Units as bbp gives them:** `ha`, `t`, `1` (a ratio). No scaling on the server.
- **Rules** (one code each, never composite): `mapbiomas_zonal_sum`, `pam_declared`, `obs_area_x_dec_yield`,
  `sum_of_amc`, `area_fraction`, `pixel_sum`, `obs_over_dec` (bbp's observed ÷ declared ratio). Session B labels them through i18n `monitor.rules.<rule>` and shows the raw code too.
- **Missing values:** `null`, never `0`. A zero from the source is `0`. bbp drops rows whose values are all zero
  or null, so a municipality with no row is `null` and reads as "zero or not reported", never as a made-up 0. `flag` passes through bbp's flag where it
  exists.
- **`format=csv`** on `/timeseries` and `/coverage` returns the same rows flattened, one row per value, with the header in the
  field order given below. File name: `monitor_<route>_r<release_id>.csv`. Encoding UTF-8, separator `,`, decimal
  `.`, values unrounded. `format=csv` on any other route is `400 bad_param`.
- **Errors:** JSON `{"code": str, "message": str}`.
  - `400 bad_param`: bad or missing parameter.
  - `404 unknown_area`, `unknown_crop`, `unknown_release`.
  - `404 not_in_release`: the release has no table for this request yet (for example residue, or Brazil-level
    totals before the bbp PR). The frontend shows "not in this release", never a number.
  - `200` with an empty list: the request is valid and there is simply nothing there.
- **Caching:** server-side key = route + every param + resolved `release_id`. `ETag` and `Cache-Control: public,
  max-age=60`.

## Enumerations (complete list; anything else is a contract bug)

| Field | Values |
|---|---|
| `label_key` | `observed`, `declared`, `obs_area_x_yield` |
| `unavailable` | `no_class` (MapBiomas has no class for the crop), `no_residue_ratio`, `not_in_release` |
| `note_key` (coverage) | `no_class`, `no_residue_ratio`, `not_in_release`, `modelled_obs_area_x_yield`, `ends_2024_second_crop_raster` |
| `flag` | bbp's SIDRA flags: `ok`, `zero`, `not_available`, `not_applicable`, `suppressed`, or `null` where bbp has none |
| `source_key` | `mapbiomas_area`, `pam_planted`, `pam_harvested`, `pam_production`, `residue` |
| `severity` | `error`, `warn` |
| `group` | `ingest`, `harmonise`, `reconcile`, `inventory`, `reach`, `publish`, `monitor` (equal to the stage until bbp loads groups) |

## Routes

### `GET /releases`
```json
{"release_id": 2, "release_label": "SYNTHETIC B (test data, not real)",
 "releases": [{"release_id": 2, "version": "0.1.0", "label": "SYNTHETIC B (test data, not real)",
   "git_commit": "64344b0", "year_start": 2008, "year_end": 2025, "loaded_at": "2026-12-07T23:20:11Z",
   "is_current": true, "preliminary_years": [2025],
   "files": [{"kind": "csv", "url": "…"}, {"kind": "gpkg", "url": "…"}, {"kind": "stac", "url": "…"}],
   "fidelity": {"compared": 0, "mismatches": 0, "max_rel_diff": 0.0}}]}
```
`files` is `[]` until release files are hosted (kind is `csv | gpkg | stac`). `preliminary_years` is `null` for a release whose rows are not readable yet (see `release`). `fidelity` is `null`
until the bbp
`monitor_fidelity` stage has run for that release (M6).
`release_id` at the top is the current one. `preliminary_years` comes from the rows bbp flags as preliminary
(`dec_preliminary`).

### `GET /crops?release=`
```json
{"release_id": 2, "release_label": "…", "crops": [
  {"code": "soybean", "has_observed": true, "has_residue": true,
   "years": {"mapbiomas": [2008, 2024], "pam": [2008, 2025], "residue": null}}]}
```
Order: soybean, sugarcane, corn_2nd, corn_1st, cotton, coffee, citrus, rice. Labels come from i18n
`monitor.crops.<code>`. `has_residue` is `false` until bbp publishes residue (§4).

### `GET /areas?release=&level=&q=&parent=`
```json
{"release_id": 2, "release_label": "…", "areas": [
  {"level": "municipality", "code": "3500007", "name": "…", "uf": "SP", "rgint": "3501"}]}
```
- `level=brazil` returns `[{"level": "brazil", "code": "BR", "name": null}]` (the name comes from i18n).
- `uf` rows carry `code` (letters) and `cd_uf`. Their names come from i18n `monitor.uf.<code>`.
- `q` is a case- and accent-insensitive prefix search on `name`. At most 50 rows.

### `GET /timeseries?crop=&level=&code=&metric=&year_from=&year_to=&release=`
`metric = area | production | residue`.
```json
{"release_id": 2, "release_label": "…", "crop": "soybean", "level": "municipality", "code": "3500007",
 "metric": "area", "unit": "ha", "spatial_unit": "municipality",
 "series": [
   {"source": "mapbiomas", "rule": "mapbiomas_zonal_sum", "label_key": "observed",
    "points": [{"year": 2018, "value": 1234.5, "min": null, "max": null, "preliminary": false, "flag": null}]},
   {"source": "pam", "rule": "pam_declared", "label_key": "declared", "points": []}],
 "harvested": {"source": "pam", "rule": "pam_declared", "points": []},
 "ratio": {"unit": "1", "rule": "obs_over_dec",
   "points": [{"year": 2018, "value": 1.07, "preliminary": false}]}}
```
- **area:**
  - Municipality: `v_crop_area` (`a_obs_ha`, `a_dec_ha`, `a_harv_ha`).
  - uf and rgint: `v_unit_ratios` (`a_obs_ha`, `a_dec_ha`), rule `sum_of_amc`.
  - Brazil: `404 not_in_release` until bbp publishes `biomass_by_unit`.
  - `harvested` is present at municipality level only. The frontend shows it in the table and CSV, not as a chart
  line.
- **production:**
  - PAM: `v_crop_area.prod_t`.
  - MapBiomas: `v_n1_municipal.production_t` where `variant='obs'`, rule `obs_area_x_dec_yield`,
    `label_key: "obs_area_x_yield"`.
  - Municipality only until `biomass_by_unit`.
- **residue:** `404 not_in_release` until bbp publishes residue. When it does, `min`/`max` are filled from the
  residue-ratio range.
- **ratio:** `v_unit_ratios.ratio` as bbp computed it. It is never divided in the API. Present for `metric=area`
  only.
- Crops with no observed source (`corn_1st`) return the `mapbiomas` series with `points: []` and
  `"unavailable": "no_class"`.
- A crop with observed area but no MapBiomas production row in bbp (cotton, rice) returns the production
  `mapbiomas` series with `points: []` and `"unavailable": "not_in_release"`.
- `preliminary` is true on PAM points and ratio points of a preliminary year, never on MapBiomas points.
- `year_from` and `year_to` are optional and inclusive.

CSV columns: `release_id, crop, level, code, metric, source, rule, spatial_unit, unit, year, value, min, max,
preliminary, flag`. Harvested rows carry `metric=area_harvested`; ratio rows carry `metric=ratio` and an empty
`source`.

### `GET /coverage?release=`
```json
{"release_id": 2, "release_label": "…", "cells": [
  {"crop": "corn_1st", "source_key": "mapbiomas_area", "available": false, "years": null,
   "modelled": false, "note_key": "no_class"}]}
```
- `source_key = mapbiomas_area | pam_planted | pam_harvested | pam_production | residue`.
- **Interim** (until bbp publishes `coverage`): `available` and `years` describe which rows exist in the release
  (first and last year with a non-null value). No value is computed. The interim rule is written in the README.
- The `residue` cell is `available: false` with `note_key` `no_residue_ratio` (cotton, rice) or `not_in_release`.
- CSV columns: `release_id, crop, source_key, available, year_first, year_last, modelled, note_key`.

### `GET /checks?release=`
```json
{"release_id": 2, "release_label": "…",
 "release": {"version": "0.1.0", "git_commit": "64344b0", "loaded_at": "…", "years": [2008, 2025],
   "inputs": [{"path": "…", "sha256": "…", "bytes": 0}]},
 "stages": [{"stage": "reconcile", "group": "reconcile", "pass": 3, "warn": 2, "error": 0}],
 "findings": [{"stage": "reconcile", "name": "…", "severity": "warn", "detail": null}]}
```
- Read from `bbp.release.manifest.checks`.
- `group` equals `stage` until bbp loads its `checks` table with groups (§4.7).
- `findings` lists the failed and warning checks by name. `detail` arrives with the checks table.

### `GET /geometry?level=&release=`
`level = municipality | rgint | uf`. A GeoJSON FeatureCollection, fetched once per release and cached.
```json
{"release_id": 4, "release_label": "…", "level": "municipality", "crs": "EPSG:4674", "type": "FeatureCollection",
 "features": [{"type": "Feature", "id": "5102504",
   "properties": {"level": "municipality", "code": "5102504", "name": "…", "uf": "MT", "rgint": "5102"},
   "geometry": {"type": "MultiPolygon", "coordinates": []}}]}
```
- **CRS: EPSG:4674 (SIRGAS 2000) lon/lat**, 3 decimals (about 110 m). Leaflet draws it as is: the offset from WGS84
  is under 1 m. This replaces EPSG:4326 from C11.
- Source: `bbp.municipality_geom` (IBGE codes), joined to the release's municipality attributes. Municipalities are
  simplified again to 0.008° for the national view. rgint (properties `code, name, uf`) and uf (`code, cd_uf`) are
  dissolved from the municipalities and simplified to 0.01°. Simplification is per feature, so hairline gaps can
  show between neighbours at street zoom.
- `id` equals `properties.code`, and every `/map` key has exactly one feature.
- Geometries carry no `crs` member of their own: the collection's `crs` covers them.
- Served sizes on the synthetic release: municipality 4.4 MB raw / 1.0 MB gzip; rgint 0.69 / 0.17 MB; uf 0.32 /
  0.09 MB.

### `GET /geometry?level=municipality&kind=point&release=`
`kind = outline` (default) `| point`. With `kind=point` the collection holds one `Point` per municipality (with
the same `id` and properties as the outlines): `ST_PointOnSurface` of the unsimplified outline, so the point
always falls inside the municipality, which a centroid does not promise. It has 4 decimals (about 11 m) and
CRS EPSG:4674, and the response carries `"kind": "point"`. It is municipality only: `kind=point` with `rgint`
or `uf`, or any other `kind`, is 400 `bad_param`. Synthetic size: 1.1 MB raw / 0.13 MB gzip. It is used to
place the Dots view.

### `GET /map?crop=&metric=&source=&year=&level=&release=`
`metric = area | production | residue`; `source = mapbiomas | pam | ratio`; `level = municipality | rgint | uf`.
```json
{"release_id": 4, "release_label": "…", "crop": "soybean", "metric": "area", "source": "pam", "year": 2024,
 "level": "municipality", "unit": "ha", "rule": "pam_declared", "spatial_unit": "municipality",
 "preliminary": false, "values": {"1100015": 812.4, "1100023": null},
 "counts": {"with_value": 1672, "total": 5571},
 "breaks": [120.5, 480.2, 1210.0, 3302.7], "classing": "quantile", "breaks_source": "api_interim"}
```
- `values` has one key for every unit of the level (5,571 municipalities, 133 rgint, 27 uf), `null` where there is
  no value. The client joins on `/geometry` ids.
- `year` defaults to the last non-preliminary year in which the requested source has values (MapBiomas for
  `mapbiomas` and `ratio`, so second-crop crops default to 2024). `preliminary` is true only for `pam` and `ratio`
  in a preliminary year.
- `counts.with_value` counts units with a positive value (any value for `ratio`). A `0` stays `0` in `values`.
- Sources and rules:
  - Area, municipality: `v_crop_area` (`a_obs_ha` with `mapbiomas_zonal_sum`, `a_dec_ha` with `pam_declared`).
  - Area, rgint/uf: `v_unit_ratios` (`sum_of_amc`).
  - `source=ratio`: `v_unit_ratios.ratio` (`obs_over_dec`, unit `1`) at any level, for `metric=area` only
    (`400 bad_param` otherwise).
  - Production, municipality only: `pam` is `prod_t` (`pam_declared`); `mapbiomas` is `v_n1_municipal.production_t`
    with `variant='obs'` (`obs_area_x_dec_yield`). Other levels are `404 not_in_release`.
  - Residue: `404 not_in_release`. `level=brazil`: `400 bad_param` (no map at that level).
- `unavailable`: `no_class` when MapBiomas has no class for the crop (every value `null`; also for `source=ratio`),
  `not_in_release` when a
  crop has no MapBiomas production rows.
- **Breaks are computed on the server, never the client** (C1, R3):
  - `breaks` holds the 4 inner edges of 5 classes. 0 and `null` are left out and get their own legend swatches.
  - `classing` is `quantile`, or `fixed` for the ratio (`[0.5, 0.8, 1.25, 2]`, symmetric on a log scale).
  - `breaks_source` is `api_interim` while the API computes the quantiles (until bbp publishes breaks; then
    `bbp`), and `fixed` for the ratio.
  - `breaks` is `null` when fewer than 5 positive values exist.
- About 105 KB raw / 37 KB gzip at municipality level.

### Decided for M4
- `/map?metric=residue`, once bbp publishes residue, is **PAM-based residue at municipality level**. A
  MapBiomas-based residue would be observed area × declared yield × residue ratio, a modelled value, and is left
  out of the map.
- Plant shapes: square = sugarcane mill, triangle = maize ethanol, circle = biodiesel, **pentagon = biogas**
  (not a hexagon, which would clash with the H3 grid), diamond = biomethane. Status: filled = operating, hollow
  with a 2 px outline = not operating.
- H3: an alternative MapBiomas-only view, later. One request (res 4, Brazil) will be served both as polygons
  (`/hexgrid?format=geojson`) and as ids (`/hexgrid`).

### Later milestones
`/hexgrid`, `/reach`, `/facilities`. `/facilities` is a whitelist: `plant_id, name, lon, lat, family, subtype,
status, operating`. Nothing financial, and nothing from Data_Biogas beyond name and coordinates.

## Fixtures

`frontend/src/features/monitor/__fixtures__/` holds JSON **captured from this API running on the synthetic national
releases** by `backend/scripts/monitor_capture_fixtures.py`. Since v0.4 they use real IBGE 2025 municipality codes,
names and outlines (from `brasil_0_004.gpkg`) with **random values** around made-up hotspots. The releases are
labelled `SYNTHETIC A/B, Brazil (test data, not real)`.
- `index.json` maps `route?sorted-query` (URL-encoded) to `{file, status}`. Error responses are stored as their
  `{code, message}` body.
- `sizes.json` gives each response's served bytes: raw, and gzip at level 9 as the API's cache sends it.
- Covered:
  - the current release, plus an older release (`not_in_release`);
  - every area level, search and parent filter;
  - a municipality (the largest soybean value in the 2024 PAM map) with its rgint and uf;
  - corn_1st (no class), cotton (no residue), a preliminary year (2025);
  - `not_in_release` (Brazil, residue, uf production) and `unknown_area`;
  - `/coverage` and `/checks`;
  - `/geometry` at all three levels;
  - `/map` for soybean 2024: mapbiomas, pam and ratio at municipality level, pam at rgint, mapbiomas at uf, the
    2025 preliminary pam map, corn_1st (`no_class`), sugarcane production, and residue (404).
- `geometry_level_municipality.json` is 4.7 MB. Keep it out of git, or regenerate it, rather than committing it
  to the frontend.

## Feedstock map (outside bbp)

Added 2026-12-10 for the Biomass Monitor bar's Rebanhos, Aquicultura and Urbano groups. Implemented in
`backend/app/api/v1/endpoints/monitor_feedstock.py` and `backend/app/services/feedstock_map.py`, behind the same
`MONITOR_ENABLED` flag. Unlike every route above, it does not read bbp: it reads `public.municipality_timeseries`
(the promoted PPM and SNIS series) through the app's own pool, in a read-only transaction. So it carries no
`release_id` or `release_label`, and it takes no `release` param.

### `GET /feedstock-map?variable=&year=`
```json
{"variable": "bovino", "source": "ibge_ppm", "source_label": "IBGE PPM", "year": 2024,
 "years": [2008, 2009, "…", 2024], "level": "municipality", "unit": "head", "rule": "as_reported",
 "spatial_unit": "municipality", "preliminary": false, "values": {"1100015": 585500.0, "3550308": 495.0,
 "3548807": null}, "counts": {"with_value": 5537, "total": 5571},
 "breaks": [4600.0, 9985.0, 19147.0, 44742.0], "classing": "quantile", "breaks_source": "api_interim"}
```
- `variable` (required), a closed list. Anything else, missing included, is `400 bad_param`:

  | Group | `variable` | `source` / `source_label` | `unit` |
  |---|---|---|---|
  | Rebanhos (herd totals) | `bovino`, `bubalino`, `caprino`, `ovino`, `equino`, `suino_total`, `galinaceos_total`, `codornas` | `ibge_ppm` / `IBGE PPM` | `head` |
  | Aquicultura | `aquicultura_peixes`, `aquicultura_camarao`, `aquicultura_moluscos` | `ibge_ppm` / `IBGE PPM` | `kg` |
  | Urbano | `esgoto_coletado`, `esgoto_tratado` | `snis` / `SNIS` | `mil_m3` |
  | Urbano | `rdo_rpu_coletado` | `snis` / `SNIS` | `t` |

  Subset herds (`suino_matrizes`, `galinaceos_galinhas`) and animal products (`leite`, `ovos_*`, `mel`) are left
  out on purpose: a subset summed with its total double-counts.
- `year`: one of `years`, the years the table holds for that variable (PPM herds 2008–2024, aquaculture 2013–2024,
  SNIS 2008–2022 today). Omitted means the last non-preliminary year. A year the table does not hold, or text that
  is not a year, is `400 bad_param`. A variable with no rows at all is `404 not_in_release`.
- `values` has one key for every municipality in `public.municipalities` (5,571), the 7-digit IBGE code.
  Values pass through **unchanged**, as IBGE and SNIS published them, in the stored `unit`: no biogas conversion,
  no scaling. The frontend may only format.
- **Missing values.** The ingest writes SIDRA `-` as `0` and drops `..`, `...` and `X` instead of writing them;
  SNIS non-answers are dropped the same way. So `0` is a measured zero, and a municipality with no row is `null`
  ("sem dado"), never `0`. The table does not keep `X` (suppressed) apart from `..` (not available), so **no
  `suppressed` flag is served**; both read as `null`.
- `preliminary` is true when the year's rows are stored with quality `preliminary` (a year bbp still marked
  preliminary at promotion).
- `counts.with_value` counts municipalities with a positive value; `total` is the number of keys.
- Breaks follow `/map`: the 4 inner edges of 5 quantile classes, computed on the server over the **national
  positive values only** (0 and `null` get their own swatches), `null` when fewer than 5 positive values exist.
  `classing` is `quantile`, `breaks_source` is `api_interim`.
- A slice stored in more than one unit answers `500 mixed_units` rather than converting.
- `format=csv` is `400 bad_param`. Caching: key = route + `variable` + `year`, 15 min; a hit opens no connection.
- About 80–100 KB raw at municipality level.
