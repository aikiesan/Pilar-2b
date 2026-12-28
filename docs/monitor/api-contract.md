# Biomass Monitor API contract (v0.6)

Status: **v0.6, 2026-12-28.** Implemented in `backend/app/api/v1/endpoints/monitor.py` and
`backend/app/services/monitor_service.py`, behind `MONITOR_ENABLED` (every route answers 404 while it is off). The
frontend builds against this file. A change here means a new version number, regenerated fixtures
(`backend/scripts/monitor_capture_fixtures.py`) and a note in the frontend PR.

Changes from v0.5: every answer that reads bbp also carries `release_version`. A failed check of severity `info` is
neither an error nor a warning in `/checks`. A release loaded by a newer bbp keeps the municipal rows IBGE marks
`not_available`. `flag` gains `no_record`: a municipal `/timeseries` keeps those PAM years, with a `null` value (empty
in the CSV).

Changes from v0.4: the API reads the bbp Monitor tables (bbp PR #7) when the release has them:
`biomass_by_unit` (residue, production at every level, Brazil totals), `map_breaks` (`breaks_source: "bbp"`),
`source_coverage` (`/coverage`, `/crops`, `/map` counts and default year) and `checks` (`/checks` with groups and
detail). Series and maps gain `aggregation`, and residue gains `residue_basis`. The new rule is
`production_x_residue_ratio`. **Residue is PAM only:** `/map?source=mapbiomas&metric=residue` is `400 bad_param`, and the
residue time series has the PAM series only. uf and rgint area use bbp's sums of municipalities (`aggregation:
sum_of_municipal`) instead of `sum_of_amc`. `v_n1_municipal` is no longer read. A release loaded before the tables
keeps the v0.4 answers (see "Releases without the Monitor tables").

Changes from v0.3: the page is map-first. New routes `/geometry` and `/map`; class breaks come from the server
(`breaks`, `classing`, `breaks_source`); geometry is EPSG:4674; a municipality with no bbp row is `null`
("zero or not reported").

Changes from v0.2: `note_key` gains `not_in_release`; CSV is offered on `/timeseries` and `/coverage` only; a
non-current release answers `not_in_release` until bbp publishes `v_<table>_all` views; `preliminary` marks PAM
points only.

Scope follows `MONITOR_PLAN.md` §0: **biomass only.** No route returns methane, N1 or factor-envelope values, and
the Monitor does not read `bbp.v_n1_municipal` at all. Plants: **name, coordinates, family and status only**
(§0a), in a later version.
**Residue is PAM residue only** (decided 2026-12-09). MapBiomas residue (observed area × declared yield × residue
ratio) is a modelled value, so it is neither mapped nor charted.

## Conventions

- **Base:** `/api/v1/monitor`. Production: `https://cp2b.unicamp.br/pilar2b/api/v1/monitor`.
- **Every response** carries `release_id` (int), `release_label` (string) and `release_version` (string, the version of
  the bbp pipeline that made the release). Two exceptions: errors, and the feedstock routes at the end of this file,
  which do not read bbp. The CSV downloads carry `release_id` in every row. The OGC API at `/api/v1/ogc` carries the
  same three fields in its collections and features. The examples below leave `release_version` out.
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
  `production_x_residue_ratio`, `sum_of_amc`, `area_fraction`, `pixel_sum`, `obs_over_dec` (bbp's observed ÷
  declared ratio).
- **Aggregation** (from `biomass_by_unit`): `none` at municipality level, `sum_of_municipal` at uf, rgint and Brazil.
  The rule names what was summed (for example `pam_declared`), and `aggregation` says it was summed. These sums
  include every municipality with a value in that source, so they can differ slightly from `sum_of_amc`, which sums
  only matched comparable areas (the ratio's basis).
- **`residue_basis`** on residue: `dry_matter | wet | as_received`, one per crop. Residue is never summed across
  crops because the basis differs. Session B labels them through i18n `monitor.rules.<rule>` and shows the raw code too.
- **Missing values:** `null`, never `0`. A zero from the source is `0`. bbp drops rows whose values are all zero
  or null, so a municipality with no row is `null` and reads as "zero or not reported", never as a made-up 0. The
  exception is a municipal area or production cell IBGE marks `...`: bbp keeps its row, so its PAM value is `null` with
  the flag `not_available`, and its MapBiomas area is served as measured, 0 included. `flag` passes through bbp's flag where it
  exists.
- **`format=csv`** on `/timeseries` and `/coverage` returns the same rows flattened, one row per value, with the header in the
  field order given below. File name: `monitor_<route>_r<release_id>.csv`. Encoding UTF-8, separator `,`, decimal
  `.`, values unrounded. `format=csv` on any other route is `400 bad_param`.
- **Errors:** JSON `{"code": str, "message": str}`.
  - `400 bad_param`: bad or missing parameter. A year (`year`, `year_from`, `year_to`) outside 1900–2100 is one.
  - `404 unknown_area`, `unknown_crop`, `unknown_release`.
  - `404 not_in_release`: the release has no table for this request (residue, Brazil totals and uf/rgint
    production in a release without `biomass_by_unit`). The frontend shows "not in this release", never a number.
  - `200` with an empty list: the request is valid and there is simply nothing there.
- **Caching:** server-side key = route + every param + resolved `release_id`. `ETag` and `Cache-Control: public,
  max-age=60`.

## Enumerations (complete list; anything else is a contract bug)

| Field | Values |
|---|---|
| `label_key` | `observed`, `declared`, `obs_area_x_yield` |
| `aggregation` | `none`, `sum_of_municipal` |
| `residue_basis` | `dry_matter`, `wet`, `as_received` |
| `unavailable` | `no_class` (MapBiomas has no class for the crop), `no_residue_ratio`, `not_in_release` |
| `note_key` (coverage) | `no_class`, `no_residue_ratio`, `not_in_release`, `modelled_obs_area_x_yield`, `ends_2024_second_crop_raster` |
| `flag` | bbp's SIDRA flags: `ok`, `zero`, `not_available`, `not_applicable`, `suppressed`; bbp's own `no_record` (IBGE has no row for that municipality, crop and year), always with a `null` value; or `null` where bbp has none |
| `source_key` | `mapbiomas_area`, `pam_planted`, `pam_harvested`, `pam_production`, `residue` |
| `severity` | `error`, `warn` |
| `group` | `ingest`, `harmonise`, `reconcile`, `inventory`, `reach`, `monitor`, `publish` (bbp's order). The stages `plants` and `scale` are in group `reach`. In a release without the `checks` table the group equals the stage |
| `breaks_source` | `bbp`, `fixed`, `api_interim` (a release without `map_breaks`) |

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
`monitor.crops.<code>`. From `source_coverage` (municipality scale): `has_observed` = MapBiomas area available,
`has_residue` = residue available (true for the 6 feedstock crops, false for cotton and rice), `years.pam` = the
span of the three PAM keys. In a release without `source_coverage`, `has_residue` is `false` and `years.residue`
is `null`.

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
Every series carries `aggregation` (`none` | `sum_of_municipal`), except the `sum_of_amc` fallback below.
- **area:**
  - Municipality: `v_crop_area` (`a_obs_ha`, `a_dec_ha`, `a_harv_ha`, SIDRA flags), `aggregation: none`.
  - uf, rgint and Brazil: `v_biomass_by_unit` (`scale` uf/rgint/`nation`, Brazil's unit is `BR`), with the row's rule
    (`mapbiomas_zonal_sum`, `pam_declared`) and `aggregation: sum_of_municipal`. `flag` is `null` at these levels.
  - `harvested` is present at municipality level only. The frontend shows it in the table and CSV, not as a chart
  line.
- **production:**
  - PAM at municipality level: `v_crop_area.prod_t` with its SIDRA flag. bbp's compact `biomass_by_unit` drops zeros
    and has no flags, so `v_crop_area` stays the source here.
  - MapBiomas at municipality level, and both sources at uf, rgint and Brazil: `v_biomass_by_unit`, rule
    `obs_area_x_dec_yield` (`label_key: "obs_area_x_yield"`) or `pam_declared`.
- **residue (PAM only):** `series` holds one entry, the `pam` series from `v_biomass_by_unit`, at every level. The rule
  is `production_x_residue_ratio`, `min`/`max` come from bbp's residue-ratio range (`value_min`/`value_max`), and
  `residue_basis` is given. Cotton and rice have no residue ratio, so their PAM series has `points: []` and
  `"unavailable": "no_residue_ratio"`, never 0. `harvested` and `ratio` are `null`.
- **ratio:** `v_unit_ratios.ratio` as bbp computed it. It is never divided in the API. Present for `metric=area`
  only. It is `null` at Brazil level (bbp has no nation ratio).
- `min`/`max` are `null` for area and production (bbp gives no range).
- Crops with no observed source (`corn_1st`) return the `mapbiomas` series with `points: []` and
  `"unavailable": "no_class"`.
- `preliminary` is true on PAM points and ratio points of a preliminary year, never on MapBiomas points.
- `year_from` and `year_to` are optional and inclusive.

CSV columns: `release_id, crop, level, code, metric, source, rule, spatial_unit, unit, year, value, min, max,
preliminary, flag, aggregation, residue_basis` (the last two added in v0.5, empty where the series has none). Harvested rows carry `metric=area_harvested`; ratio rows carry `metric=ratio` and an empty
`source`.

### `GET /coverage?release=`
```json
{"release_id": 2, "release_label": "…", "cells": [
  {"crop": "corn_1st", "source_key": "mapbiomas_area", "available": false, "years": null,
   "modelled": false, "note_key": "no_class"}]}
```
- `source_key = mapbiomas_area | pam_planted | pam_harvested | pam_production | residue`.
- From `v_source_coverage` at municipality scale. Per cell: `available` = some year has a unit with a value, `years`
  = the first and last such year, and `modelled` and `note_key` as bbp gives them (`no_class`,
  `ends_2024_second_crop_raster`, `no_residue_ratio`). The `residue` key is PAM residue.
- **A release without `source_coverage`:** `available` and `years` describe which rows exist in `v_crop_area`, and
  the `residue` cell is `available: false` with `note_key` `no_residue_ratio` (cotton, rice) or `not_in_release`.
- CSV columns: `release_id, crop, source_key, available, year_first, year_last, modelled, note_key`.

### `GET /checks?release=`
```json
{"release_id": 2, "release_label": "…",
 "release": {"version": "0.1.0", "git_commit": "64344b0", "loaded_at": "…", "years": [2008, 2025],
   "inputs": [{"path": "…", "sha256": "…", "bytes": 0}]},
 "stages": [{"stage": "reconcile", "group": "reconcile", "pass": 3, "warn": 2, "error": 0}],
 "findings": [{"stage": "reconcile", "name": "…", "severity": "warn", "detail": null}]}
```
- From `v_checks`: one `stages` row per (stage, group), in bbp's group order. `pass` counts passed checks; `warn` and
  `error` count failed checks by their severity (a row's severity is the level it has when it fails). A failed `info`
  check is a note: it is in neither count and not in `findings`.
- `findings` lists the failed checks, with bbp's `detail` text.
- `release.inputs` comes from `bbp.release.manifest`.
- **A release without the `checks` table:** stages and findings come from `bbp.release.manifest.checks`, `group`
  equals `stage`, and `detail` is `null`.

### `GET /geometry?level=&release=`
`level = municipality | rgint | uf`. A GeoJSON FeatureCollection, fetched once per release and cached.
```json
{"release_id": 4, "release_label": "…", "level": "municipality", "crs": "EPSG:4674", "type": "FeatureCollection",
 "features": [{"type": "Feature", "id": "5102504",
   "properties": {"level": "municipality", "code": "5102504", "name": "…", "uf": "MT", "rgint": "5102"},
   "geometry": {"type": "MultiPolygon", "coordinates": []}}]}
```
- **CRS: EPSG:4674 (SIRGAS 2000) lon/lat.** Leaflet draws it as is: the offset from WGS84 is under 1 m. This
  replaces EPSG:4326 from C11.
- Source, by preference:
  1. **`public.monitor_unit_geometry`** (migration 045), when it exists, the API's role may read it, and it has
     rows for the level. It is built by `backend/scripts/build_monitor_geometry.py`:
     - the full-resolution IBGE mesh is simplified once by mapshaper, at a 700 m interval, with shared borders;
     - the municipalities are snapped to the 0.001° grid of the served decimals and repaired;
     - rgint and uf are dissolved from the snapped municipalities, so each is exactly their union;
     - every outline is checked valid as served (3 decimals, about 110 m), so rounding on output changes
       nothing.

     Neighbours meet on one line at all three levels, with no gaps, and nothing is simplified or dissolved per
     request.
  2. **Otherwise** (table absent or empty, as in CI and `cp2b_bbp_d`): `bbp.municipality_geom` (IBGE codes).
     - Municipalities are simplified again per feature to 0.008°.
     - rgint and uf are dissolved from the municipalities and simplified to 0.01°.
     - Coordinates are served at 3 decimals (about 110 m).
     - Simplification is per feature, so hairline gaps can show between neighbours.

  Either way, the units and their properties come from the release's municipality attributes, joined on their
  codes: rgint has `code, name, uf`, and uf has `code, cd_uf`.
- `id` equals `properties.code`, and every `/map` key has exactly one feature.
- Geometries carry no `crs` member of their own: the collection's `crs` covers them.
- Served sizes (MB raw / MB gzip, as the response cache encodes them):

  | Level | Built outlines | Fallback |
  |---|---|---|
  | municipality | 6.04 / 1.47 | 4.40 / 1.03 |
  | rgint | 1.17 / 0.30 | 0.69 / 0.17 |
  | uf | 0.48 / 0.14 | 0.32 / 0.09 |

  A cold rgint or uf request takes about 0.1 s and 0.02 s on the built outlines, against about 2.5 s and 2.8 s
  on the fallback, which dissolves per request.

### `GET /geometry?level=municipality&kind=point&release=`
`kind = outline` (default) `| point`. With `kind=point` the collection holds one `Point` per municipality (with
the same `id` and properties as the outlines): `ST_PointOnSurface` of the unsimplified outline, so the point
always falls inside the municipality, which a centroid does not promise. It has 4 decimals (about 11 m) and
CRS EPSG:4674, and the response carries `"kind": "point"`. It is municipality only: `kind=point` with `rgint`
or `uf`, or any other `kind`, is 400 `bad_param`. Synthetic size: 1.1 MB raw / 0.13 MB gzip. It is used to
place the Dots view.

### `GET /map?crop=&metric=&source=&year=&level=&uf=&release=`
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
- `year` defaults to the last non-preliminary year in which `v_source_coverage` (at the map's level) has a unit
  with a value for every key the request needs. The keys are: `mapbiomas` area → `mapbiomas_area`; `pam` area →
  `pam_planted`; `ratio` → `mapbiomas_area` and `pam_planted`; `pam` production → `pam_production`; `mapbiomas`
  production → `mapbiomas_area` and `pam_production`; residue → `residue`. So second-crop crops default to 2024 on
  MapBiomas. `preliminary` is true only for `pam` and `ratio` in a preliminary year.
- `counts`: from `v_source_coverage` (`units_with_value`, `units_total`) when one key is exactly the request
  (`mapbiomas` area, `pam` area, `pam` production, residue). For `mapbiomas` production and `ratio` they are counted
  from `values`: units with a positive value, or any value for `ratio`. A `0` stays `0` in `values`.
- `aggregation` (`none` | `sum_of_municipal`) is given on every map except `ratio` and the `sum_of_amc` fallback
  (rgint/uf area in a release without `biomass_by_unit`). On residue, `residue_basis` is given (the crop's basis,
  even for a year with no rows).
- Sources and rules:
  - Municipality area and municipality PAM production: `v_crop_area` (`a_obs_ha` with `mapbiomas_zonal_sum`,
    `a_dec_ha` and `prod_t` with `pam_declared`). It keeps the zeros that bbp's compact `biomass_by_unit` drops, so
    a reported 0 is 0 here as in `/timeseries`.
  - Area at rgint/uf, MapBiomas production, production at rgint/uf and residue: `v_biomass_by_unit`, with the row's
    rule (`mapbiomas_zonal_sum`, `pam_declared`, `obs_area_x_dec_yield`, `production_x_residue_ratio`).
  - `source=ratio`: `v_unit_ratios.ratio` (`obs_over_dec`, unit `1`) at any level, for `metric=area` only
    (`400 bad_param` otherwise).
  - **Residue is PAM only**, at municipality, rgint and uf. `source=mapbiomas&metric=residue` is `400 bad_param`.
  - `level=brazil`: `400 bad_param` (no map at that level).
- `unavailable`:
  - `no_class` when MapBiomas has no class for the crop (every value `null`; also for `source=ratio`);
  - `no_residue_ratio` for residue of cotton and rice (every value `null`, `200`);
  - `not_in_release` for MapBiomas production in a release without `biomass_by_unit`.
- **Breaks are computed on the server, never the client** (C1, R3):
  - `breaks` holds the 4 inner edges of 5 classes. 0 and `null` are left out and get their own legend swatches.
  - From `v_map_breaks` for (level, year, crop, metric, source): `classing` is `quantile`, or `fixed` for the ratio
    (`[0.5, 0.8, 1.25, 2]`, symmetric on a log scale). `breaks_source` is `bbp`, or `fixed` for the ratio.
  - `breaks` is `null` when bbp found fewer than 5 positive units (its edges are NULL). The API does not make its own
    classes then.
  - A release without `map_breaks`: the API computes the quantiles itself (`breaks_source: "api_interim"`).
- `uf` (optional, `SP` or `sp`; added 2026-12-23, also on `/feedstock-map`): only that state's municipalities.
  `values`, `counts` and `breaks` are then the state's: `breaks` are quintiles of its positive values
  (`breaks_source: "api_state"`, `null` with fewer than 5), and the answer carries `"uf": "SP"`. The ratio keeps
  its fixed classes. `year` and `preliminary` are the national answer's. A value that is not a state, or `uf` with
  `level=rgint` or `uf`, is `400 bad_param`. Without `uf` the answer is unchanged.
- `region` (optional; added 2026-12-23, also on `/feedstock-map`): `norte`, `nordeste`, `centro-oeste`, `sudeste` or
  `sul`. The same as `uf`, for the region's states: classes of its own (`breaks_source: "api_region"`) and
  `"region": "sul"` in the answer. Anything else, `uf` and `region` together, or `region` with `level=rgint` or `uf`,
  is `400 bad_param`.
- `/timeseries` takes `level=region&code=sul`: each year is the sum of the region's states in `v_biomass_by_unit`, and
  a year in which no state has a value has no point. `min` and `max` are `null` and there is no `ratio`: ranges and
  ratios do not add up. An unknown region is `404 unknown_area`; a release without `biomass_by_unit` is
  `404 not_in_release`. `/feedstock-timeseries` takes it too (an unknown region is `400 bad_param` there).
- About 105 KB raw / 37 KB gzip at municipality level.

### `GET /place-crops?uf=&region=&release=`
Added 2026-12-23: what one state or one region grows, so a page can open on a crop that is there. Exactly one of `uf`
and `region`, else `400 bad_param`.
```json
{"release_id": 4, "release_label": "…", "year": 2024,
 "crops": [{"code": "soybean", "years": [2008, 2025],
            "sources": {"pam": [2008, 2025], "mapbiomas": [2008, 2024]}, "area_ha": 5773424.0},
           {"code": "cotton", "years": null, "sources": {"pam": null, "mapbiomas": null}, "area_ha": null}]}
```
- One row per crop of `/crops`. `years`: the first and last year with a positive area there, declared or observed,
  preliminary years included; `null` when it has none. `sources`: the same for each source apart, since the satellite
  covers fewer years than the declared numbers and not the same ones in every state. `area_ha`: the declared area in `year`, the last final year.

### Decided for M4 (extended 2026-12-09)
- `/map?metric=residue` is **PAM-based residue at municipality, rgint and uf level**. MapBiomas-based residue
  (observed area × declared yield × residue ratio) is a modelled value and is left out of both the map and the time
  series.
- Plant shapes: square = sugarcane mill, triangle = maize ethanol, circle = biodiesel, **pentagon = biogas**
  (not a hexagon, which would clash with the H3 grid), diamond = biomethane. Status: filled = operating, hollow
  with a 2 px outline = not operating.
- H3: an alternative MapBiomas-only view, later. One request (res 4, Brazil) will be served both as polygons
  (`/hexgrid?format=geojson`) and as ids (`/hexgrid`).

### Later milestones
`/hexgrid`, `/reach`, `/facilities`. `/facilities` is a whitelist: `plant_id, name, lon, lat, family, subtype,
status, operating`. Nothing financial, and nothing from Data_Biogas beyond name and coordinates.

## Releases without the Monitor tables

A table is used when its view exists and holds rows for the requested release (current: `v_<table>`; other releases:
`v_<table>_all` filtered by `release_id`). Otherwise the route keeps its v0.4 answer:

| Table missing | Answer |
|---|---|
| `biomass_by_unit` | residue, Brazil totals and uf/rgint production are `404 not_in_release`; uf/rgint area comes from `v_unit_ratios` (`sum_of_amc`, no `aggregation`); municipality MapBiomas production is `points: []` / `unavailable: not_in_release` (it came from `v_n1_municipal`, which is no longer read) |
| `map_breaks` | API quantiles, `breaks_source: "api_interim"` |
| `source_coverage` | coverage and crops from the rows in `v_crop_area`; default year and counts from the map's rows |
| `checks` | stages and findings from the manifest, `detail: null` |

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
  - `not_in_release` (Brazil, residue, uf production) and `unknown_area`. These were captured from a release without the
    Monitor tables (v0.4) and must be recaptured from a release that has them;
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
`release_id`, `release_label` or `release_version`, and it takes no `release` param.

### `GET /feedstock-map?variable=&year=&uf=`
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
- `uf`: one state, with the rules given under `/map`.
- `format=csv` is `400 bad_param`. Caching: key = route + `variable` + `year` (+ `uf` when given), 15 min; a hit opens no connection.
- About 80–100 KB raw at municipality level.

### `GET /feedstock-timeseries?variable=&level=&code=`
Added 2026-12-23 for the year bars and the total of `/map`'s Monitor tab.
```json
{"variable": "bovino", "source": "ibge_ppm", "source_label": "IBGE PPM", "level": "uf", "code": "SP",
 "unit": "head", "rule": "as_reported", "aggregation": "sum_of_municipal",
 "points": [{"year": 2014, "value": 10126159.0, "with_value": 628, "reported": 628, "preliminary": false}]}
```
- `variable`: the list of `/feedstock-map`. `level` and `code`: `brazil` with `BR`, `uf` with letters (`SP`), or
  `municipality` with the 7-digit code. Anything else is `400 bad_param`; a municipality that does not exist is
  `404 unknown_area`.
- One point for every year the table holds for the variable, ascending. `value` is the municipality's own number
  (`aggregation: none`) or the plain sum of the scope's municipalities that have a row (`sum_of_municipal`). It is
  `null`, never `0`, when none has one.
- `with_value` counts the municipalities with a positive value that year; `reported` those with a number, zero
  included. In SNIS both vary with who answered, so totals of two years, or of a state and Brazil, do not compare:
  `/map` shows `reported` instead of a change or a share.
- Read-only, no `release`, no CSV, cached as `/feedstock-map`.
