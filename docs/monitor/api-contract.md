# Biomass Monitor API contract (v0.3)

Status: **v0.3, 2026-12-07.** Implemented in `backend/app/api/v1/endpoints/monitor.py` and
`backend/app/services/monitor_service.py`, behind `MONITOR_ENABLED` (every route answers 404 while it is off). The
frontend builds against this file. A change here means a new version number, regenerated fixtures
(`backend/scripts/monitor_capture_fixtures.py`) and a note in the frontend PR.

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
- **Missing values:** `null`, never `0`. A zero from the source is `0`. `flag` passes through bbp's flag where it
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

### Decided for M4
- `/map` takes a `year` param, defaulting to the last non-preliminary year.
- `/map?indicator=residue` is **PAM-based residue at municipality level**. A MapBiomas-based residue would be
  observed area × declared yield × residue ratio, a modelled value, and is left out of the map.
- Plant shapes: square = sugarcane mill, triangle = maize ethanol, circle = biodiesel, **pentagon = biogas**
  (not a hexagon, which would clash with the H3 grid), diamond = biomethane. Status: filled = operating, hollow
  with a 2 px outline = not operating.
- H3 at M4: one request (res 4, Brazil) is served both as polygons (`/hexgrid?format=geojson`) and as ids
  (`/hexgrid`). Session B measures payload, parse and render for each before deciding.

### Later milestones (shapes fixed at M4)
`/map`, `/geometry`, `/hexgrid`, `/reach`, `/facilities`. `/facilities` is a whitelist: `plant_id, name, lon,
lat, family, subtype, status, operating`. Nothing financial, and nothing from Data_Biogas beyond name and
coordinates.

## Fixtures

`frontend/src/features/monitor/__fixtures__/` holds JSON **captured from this API running on the synthetic
releases** (bbp `SYNTHETIC A/B`, made-up municipalities, random values) by
`backend/scripts/monitor_capture_fixtures.py`. `index.json` maps `route?sorted-query` (URL-encoded) to
`{file, status}`; error responses are stored as their `{code, message}` body. Covered states: current release and
`release=1` (`not_in_release`); every area level, search and parent filter; cotton (no residue); corn_1st (no
observed area); a preliminary year (2025); municipality, rgint and uf levels; `not_in_release` (Brazil, residue,
uf production); `unknown_area`; `/coverage` and `/checks`.
