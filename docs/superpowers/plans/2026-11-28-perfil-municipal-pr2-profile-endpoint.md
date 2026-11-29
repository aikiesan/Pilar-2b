# Municipality profile PR 2: `/profile` endpoint — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `GET /api/v1/municipalities/{ibge}/profile` returns, in one request, everything the new profile page needs that `/metrics` and `/context` do not: place (distances, server-rendered SVG map with labels, state inset), people, land and production, with `available` flags.

**Architecture:** Two pure modules hold the rules (map geometry and label placement; reference-city and capital rules) and are unit-tested without a database. One service module runs the SQL and assembles the payload from those rules. The endpoint is a thin wrapper with validation, 404 and the existing in-process response cache. PostGIS projects and simplifies the polygons (`ST_Affine` + `ST_SimplifyPreserveTopology` + `ST_AsSVG`), so no geometry travels to Python.

**Tech Stack:** FastAPI, psycopg2 (RealDictCursor via `get_db`), PostgreSQL 18 + PostGIS 3.6, pytest.

**Spec:** `docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md` (section "2. Endpoint"; "Riscos" for the label edge cases). Mock reference: `docs/superpowers/specs/2026-11-28-perfil-municipal-seo/build_mock.py` (`Proj`, `hav`, frame ± 0.62, `free`, `clear`, `RESERVED`, scale bar).

**Branch:** `feat/profile-endpoint`, worktree `A:\Pilar-2b-profile-api`, stacked on `feat/profile-data` (PR #63). Open the PR against `main` after #63 merges; until then its diff includes PR 1.

## Global Constraints

- Absent is `null`, never 0 (spec: "campos ausentes = `null`, nunca 0"). An empty section is `null` with `available.<section> = false`.
- Nothing in the endpoint depends on SP/MG: any of the 5,571 codes answers; outside the CP2b view `available.energy = false`.
- Map frame: neighbours' bbox centre ± 0.62 × extent, viewBox `0 0 760 560`; inset `0 0 220 150`, pad 6 (values from `build_mock.py`).
- Label rule ported from `build_mock.py` without the Itaberá-only `NUDGE`.
- Map payload (paths + labels) below ~60 KB per municipality (spec "Deixado ao construtor").
- Out-of-scope neighbours appear on the map with "Name (UF)" and `in_scope: false`; the page decides links.
- Lint: black ≥ 26.5.1, isort, flake8 max-line 100 `--extend-ignore=E203,W503`. Subset runs: `python -m pytest ... --no-cov -p no:cacheprovider`.
- Commits: English Conventional Commits, `type(scope): lowercase imperative`, ≤ 72 chars, no period, no AI attribution. Lucas commits; run `git status` after each commit (a hook rejection leaves files staged).

## Decisions already taken (from recon, 28/11)

- **Geometry:** `municipalities.geometry` simplified in pixel units after projection, not `geometry_overview` (locally only SP has an overview, and it is coarse at municipal zoom). Cost if wrong: slower query; Task 4 measures it.
- **Seat coordinate:** the seat municipality's `centroid_lat/lng` (no seats table). Recorded as a limitation in the docstring (spec allows it).
- **`harvested_ha` dropped:** harvested area is not in the DB; adding it needs a new source.
- **Crops return keys only** (`pam_soja_em_grao`); labels come from i18n in PR 3. Only `pam_*` variables with unit `t` (excludes the aliases `soybean_producao`, `corn_producao`, `citrus_producao`).
- **`population_2022`** from `ibge_censo_historico` (year 2022), because `municipalities.population` is NULL locally.
- **Capital:** `null` when the municipality is the capital itself (spec: the capital's paragraph omits the distance).
- **Scale bar:** 20 km as in the mock, but stepped to 5/10/20/50/100 km so the bar stays 60–160 px (João Pinheiro's frame is ~10× Itaberá's). Ruling against the spec's literal "20 km"; cost if wrong: one constant.
- **Label anchor:** `ST_PointOnSurface` (always inside the polygon) instead of the mock's ring centroid, which can fall outside a concave municipality.

## Review Focus

1. A capital or a regional seat (São Paulo 3550308, Sorocaba 3552205): `nearest_city` falls back to the intermediate seat, then `null`; never the municipality itself.
2. Tiny municipalities with many neighbours (São Caetano do Sul 3548807): labels must not stack into unreadable piles; contact sheet check in Task 6.
3. Huge municipalities (João Pinheiro 3136306): payload size and query time stay within budget.
4. A municipality created after 1970 (Ilha Comprida 3520426): history starts at 2000, no zero rows.
5. Empty tables (fresh production before PR 1 loads): every section `null`, flags `false`, HTTP 200, no 500.

---

### Task 1: Map geometry and label rules (pure)

**Files:**
- Create: `cp2b-workspace/NewLook/backend/app/services/profile_map.py`
- Test: `cp2b-workspace/NewLook/backend/tests/unit/services/test_profile_map.py`

**Interfaces:**
- Produces:
  - `haversine_km(lng1: float, lat1: float, lng2: float, lat2: float) -> float` (R = 6371).
  - `frame_from_bbox(minx, miny, maxx, maxy, factor=0.62) -> tuple[float, float, float, float]`: centre ± factor × extent, as (minx, miny, maxx, maxy).
  - `class Proj` with `Proj.fit(minx, miny, maxx, maxy, w, h, pad=0) -> Proj` (same maths as the mock), `p(lng, lat) -> tuple[float, float]`, `inverse(x, y) -> tuple[float, float]`, `viewport_bbox() -> tuple[minx, miny, maxx, maxy]` (degrees covered by 0..w × 0..h), `affine() -> tuple[float, float, float, float]` = `(a, e, xoff, yoff)` for `ST_Affine(g, a, 0, 0, e, xoff, yoff)`, and `px_per_km` (`s / 111.32`).
  - `scale_bar(px_per_km: float) -> dict` → `{"km": int, "px": float}`.
  - `@dataclass Feature(ibge_code: str, name: str, uf: str, x: float, y: float, area: float, kind: str)` with kind in `self | neighbour | other`.
  - `place_labels(features: list[Feature], self_uf: str, w=760, h=560) -> list[dict]` → `{"text", "x", "y", "kind"}`.

- [ ] **Step 1: Write the failing tests**

```python
def test_haversine_matches_mock_distances():
    # build_mock.py: Itaberá centroid → Itapeva city 29.8 km, → São Paulo 257.9 km
    cent = (-49.1437, -23.8620)  # executor: take the mock's printed centroid if it differs
    assert haversine_km(*cent, -48.8755, -23.9819) == pytest.approx(29.8, abs=0.3)
    assert haversine_km(*cent, -46.6333, -23.5505) == pytest.approx(257.9, abs=0.5)

def test_frame_is_centre_plus_minus_062_extent():
    assert frame_from_bbox(0, 0, 10, 4) == pytest.approx((-1.2, -0.48, 11.2, 4.48))

def test_proj_round_trip_and_svg_affine():
    p = Proj.fit(-50, -25, -48, -23, 760, 560)
    x, y = p.p(-49, -24)
    assert p.inverse(x, y) == pytest.approx((-49, -24))
    a, e, xo, yo = p.affine()
    # ST_AsSVG writes -y, so the affine must yield -screen_y
    assert (a * -49 + xo, -(e * -24 + yo)) == pytest.approx((x, y))

def test_viewport_covers_frame():
    p = Proj.fit(-50, -25, -48, -23, 760, 560)
    vx0, vy0, vx1, vy1 = p.viewport_bbox()
    assert vx0 <= -50 and vy0 <= -25 and vx1 >= -48 and vy1 >= -23

@pytest.mark.parametrize("ppk, km", [(4.0, 20), (0.5, 100), (20.0, 5)])
def test_scale_bar_steps_keep_60_to_160_px(ppk, km):
    bar = scale_bar(ppk)
    assert bar["km"] == km and 60 <= bar["px"] <= 160

def test_neighbours_always_labelled_with_uf_suffix_outside_home_state():
    feats = [Feature("1", "Itaberá", "SP", 380, 280, 1, "self"),
             Feature("2", "Sengés", "PR", 300, 200, 1, "neighbour"),
             Feature("3", "Itapeva", "SP", 450, 250, 1, "neighbour")]
    texts = {l["text"] for l in place_labels(feats, "SP")}
    assert {"Itaberá", "Sengés (PR)", "Itapeva"} <= texts

def test_other_labels_skip_collisions_reserved_corners_and_edges():
    feats = [Feature("1", "Itaberá", "SP", 380, 280, 1, "self"),
             Feature("4", "Big", "SP", 382, 282, 9, "other"),       # collides with self
             Feature("5", "Corner", "SP", 700, 20, 8, "other"),     # capital label corner
             Feature("6", "Inset", "SP", 100, 500, 7, "other"),     # inset corner
             Feature("7", "Edge", "SP", 10, 280, 6, "other"),       # within 30 px of edge
             Feature("8", "Fine", "SP", 200, 150, 5, "other")]
    assert [l["text"] for l in place_labels(feats, "SP") if l["kind"] == "other"] == ["Fine"]

def test_others_are_tried_by_descending_area():
    feats = [Feature("1", "S", "SP", 380, 280, 1, "self"),
             Feature("a", "Small", "SP", 200, 150, 1, "other"),
             Feature("b", "Large", "SP", 205, 152, 9, "other")]
    assert [l["text"] for l in place_labels(feats, "SP") if l["kind"] == "other"] == ["Large"]
```

- [ ] **Step 2: Run to verify they fail**

Run: `python -m pytest tests/unit/services/test_profile_map.py --no-cov -p no:cacheprovider -q`
Expected: FAIL (ImportError: `app.services.profile_map`).

- [ ] **Step 3: Implement `app/services/profile_map.py`**

Port `Proj`, `hav`, `free`, `clear`, `RESERVED` from `build_mock.py`: `RESERVED = [(w-200, 0, w, 50), (0, h-230, 225, h)]`; widths `len(text) * 8` for neighbours, `len(text) * 6.5` for others, 120 for self; edge margin 30 for others; self label at `(x, y + 2)`; neighbour text gets ` (UF)` when `uf != self_uf`. Affine: `a = k*s`, `e = s`, `xoff = ox - minx*s`, `yoff = -(oy + maxy*s)`. Scale steps `(5, 10, 20, 50, 100)`: prefer 20, otherwise the first step whose bar lands in 60–160 px. Module docstring cites the mock as origin.

- [ ] **Step 4: Run to verify they pass**

Run: same command. Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
cd /a/Pilar-2b-profile-api && git add cp2b-workspace/NewLook/backend/app/services/profile_map.py cp2b-workspace/NewLook/backend/tests/unit/services/test_profile_map.py
git commit -m "feat(profile): add map projection and label placement rules"
git status
```

### Task 2: Reference city and capital rules (pure)

**Files:**
- Create: `cp2b-workspace/NewLook/backend/app/services/profile_place.py`
- Test: `cp2b-workspace/NewLook/backend/tests/unit/services/test_profile_place.py`

**Interfaces:**
- Consumes: `haversine_km` (Task 1).
- Produces:
  - `CAPITAL_BY_UF: dict[str, str]` (27 codes, below).
  - `seat_candidates(region_name: str) -> list[str]`: `[full name]`, then the first city when the name is composite (split on `" - "`, else on `"-"`).
  - `find_seat(region_name: str, rows: list[dict]) -> dict | None`: first candidate whose `municipality_name` matches exactly in `rows`.
  - `reference_city(self_row: dict, region_rows: list[dict]) -> dict | None` → `{"ibge_code", "name", "km"}`. `self_row` and each row carry `ibge_code, municipality_name, immediate_region, immediate_region_code, intermediate_region, intermediate_region_code, centroid_lat, centroid_lng`; `region_rows` = every municipality of the same intermediate region.
  - `capital_of(self_row: dict, capital_row: dict | None) -> dict | None` → `{"ibge_code", "name", "km"}`, or `None` for the capital itself or a missing row.

`CAPITAL_BY_UF` = AC 1200401, AL 2704302, AP 1600303, AM 1302603, BA 2927408, CE 2304400, DF 5300108, ES 3205309, GO 5208707, MA 2111300, MT 5103403, MS 5002704, MG 3106200, PA 1501402, PB 2507507, PR 4106902, PE 2611606, PI 2211001, RJ 3304557, RN 2408102, RS 4314902, RO 1100205, RR 1400100, SC 4205407, SP 3550308, SE 2800308, TO 1721000 (all 27 checked against the DB on 28/11).

- [ ] **Step 1: Write the failing tests**

```python
@pytest.mark.parametrize("name, expected", [
    ("Itapeva", ["Itapeva"]),
    ("Caraguatatuba - Ubatuba - São Sebastião", ["Caraguatatuba - Ubatuba - São Sebastião", "Caraguatatuba"]),
    ("Presidente Epitácio-Presidente Venceslau", ["Presidente Epitácio-Presidente Venceslau", "Presidente Epitácio"]),
])
def test_seat_candidates(name, expected): ...

def test_hyphenated_municipality_name_matches_whole_before_split():
    rows = [row("3515103", "Embu-Guaçu")]
    assert find_seat("Embu-Guaçu", rows)["ibge_code"] == "3515103"

def test_reference_is_immediate_seat():          # Itaberá → Itapeva, km ≈ haversine of centroids
def test_seat_itself_falls_back_to_intermediate_seat():   # Itapeva → Sorocaba
def test_intermediate_seat_itself_gets_none():   # Sorocaba → None
def test_unresolved_seat_name_falls_back_then_none():
def test_capital_distance_and_capital_itself_is_none():
def test_capital_table_has_27_ufs_and_codes_start_with_uf_prefix():
    assert len(CAPITAL_BY_UF) == 27
    assert CAPITAL_BY_UF["SP"] == "3550308" and CAPITAL_BY_UF["MG"] == "3106200"
```

(`row(...)` is a local helper building the dict above; the reference tests use real centroids from the DB for Itaberá, Itapeva, Sorocaba.)

- [ ] **Step 2: Run to verify they fail** — `python -m pytest tests/unit/services/test_profile_place.py --no-cov -p no:cacheprovider -q` → ImportError.
- [ ] **Step 3: Implement `app/services/profile_place.py`** — `km` rounded to 1 decimal. Docstring records the seat-centroid limitation.
- [ ] **Step 4: Run to verify they pass** — same command, all PASS.
- [ ] **Step 5: Commit**

```bash
git add cp2b-workspace/NewLook/backend/app/services/profile_place.py cp2b-workspace/NewLook/backend/tests/unit/services/test_profile_place.py
git commit -m "feat(profile): add reference city and state capital rules"
git status
```

### Task 3: People, land and production sections

**Files:**
- Create: `cp2b-workspace/NewLook/backend/app/services/municipality_profile.py`
- Test: `cp2b-workspace/NewLook/backend/tests/unit/services/test_municipality_profile.py`
- Test: `cp2b-workspace/NewLook/backend/tests/integration/test_municipality_profile_db.py` (`@pytest.mark.database`, uses `db_connection`; skips without `TEST_DATABASE_URL`)

**Interfaces:**
- Produces (pure shapers, then thin loaders taking a cursor):
  - `PYRAMID_GROUPS: tuple[str, ...]` = the 17 groups `"0-4" … "75-79", "80+"`; a unit test asserts it equals `ingest.sources.ibge_censo_idade.source.AGE_GROUPS` (the app does not import `ingest` at runtime).
  - `shape_people(base: dict, series_rows: list[dict], state_density: float | None) -> dict | None`. `series_rows` = timeseries rows `{source_id, variable, year, value}` for `ibge_censo_idade` and `ibge_censo_historico`. Output keys exactly as the spec: `population_2022, urban, rural, pyramid[{age, m, f}], history[{year, pop}], gdp_per_capita{value, year}|null, density, state_density`. Pyramid `m` = variable suffix `_h` (homens), `f` = `_m` (mulheres). `density = round(pop_2022 / area_km2, 2)`; `state_density` rounded to integer. `None` when there is no 2022 population.
  - `shape_land(rows: list[dict]) -> dict | None` → `{"years": [...], "series": {group: [ha per year]}, "unit": "ha"}`, nine groups including `soy`, 0.0 for a group missing in a year that has data, rounded to 1 decimal.
  - `shape_production(crop_rows: list[dict], herd_rows: list[dict]) -> dict | None` → `{"crops": [{"key", "t"}] (top 6, desc, > 0), "crops_year": int, "herds": {...,"year"} | None}`.
  - `load_people(cur, ibge: str, uf: str) -> dict | None`, `load_land(cur, ibge) -> dict | None`, `load_production(cur, ibge) -> dict | None`.
  - `_STATE_DENSITY_CACHE: dict[str, float | None]` (per process, per UF: Σ census-2022 population / Σ `area_km2`).

- [ ] **Step 1: Write the failing unit tests** (fake rows, no DB)

```python
def test_pyramid_groups_match_ingest(): ...
def test_people_from_itabera_rows():
    # urban 12320, rural 5663, history 1970 14585 … 2022 17983 (PR 1 load)
    assert people["population_2022"] == 17983
    assert people["history"][0] == {"year": 1970, "pop": 14585}
    assert people["pyramid"][0]["age"] == "0-4" and len(people["pyramid"]) == 17
    assert people["density"] == round(17983 / 1100.25, 2)
def test_people_gdp_null_when_column_null(): ...
def test_people_none_without_2022_population(): ...
def test_history_has_no_rows_before_creation():   # Ilha Comprida rows 2000, 2010, 2022 → 3 entries, no zeros
def test_land_fills_missing_group_with_zero_only_in_years_with_data(): ...
def test_land_none_without_rows(): ...
def test_production_top6_pam_tonnes_desc_excludes_zero(): ...
def test_production_herds_latest_year_and_none_when_absent(): ...
```

- [ ] **Step 2: Run** — `python -m pytest tests/unit/services/test_municipality_profile.py --no-cov -p no:cacheprovider -q` → ImportError.
- [ ] **Step 3: Implement shapers and loaders.** SQL for production: crops = `source_id LIKE 'pam\_%' AND variable LIKE 'pam\_%' AND unit = 't'` at that municipality's latest PAM year; herds = `source_id = 'ibge_ppm' AND variable IN ('bovino','galinaceos_total','suino_total')` at its latest PPM year.
- [ ] **Step 4: Run** — unit tests PASS.
- [ ] **Step 5: Write the DB integration tests**, run against the local Docker DB:

```python
def test_itabera_people_land_production(cur):
    assert load_people(cur, "3521705", "SP")["urban"] == 12320
    land = load_land(cur, "3521705")
    assert land["years"][0] == 1985 and land["years"][-1] == 2025
    assert round(land["series"]["soy"][-1]) == 57547
    crops = load_production(cur, "3521705")["crops"]
    assert crops[0] == {"key": "pam_soja_em_grao", "t": 163463.0}
    assert all(c["key"].startswith("pam_") for c in crops)
def test_mg_municipality_has_all_sections(cur):        # Uberlândia 3170206
def test_ilha_comprida_history_starts_2000(cur):        # 3520426
```

Run: `TEST_DATABASE_URL=<local DSN> python -m pytest tests/integration/test_municipality_profile_db.py --no-cov -p no:cacheprovider -q` (DSN from the local `.env`; never echo it)
Expected: PASS. Without the variable: SKIPPED.

- [ ] **Step 6: Commit**

```bash
git add cp2b-workspace/NewLook/backend/app/services/municipality_profile.py cp2b-workspace/NewLook/backend/tests/unit/services/test_municipality_profile.py cp2b-workspace/NewLook/backend/tests/integration/test_municipality_profile_db.py
git commit -m "feat(profile): assemble people, land and production sections"
git status
```

### Task 4: Map and inset from PostGIS

**Files:**
- Modify: `cp2b-workspace/NewLook/backend/app/services/municipality_profile.py`
- Test: the two test files from Task 3

**Interfaces:**
- Consumes: Task 1 (`frame_from_bbox`, `Proj`, `Feature`, `place_labels`, `scale_bar`), Task 2 (`reference_city`, `capital_of`, `CAPITAL_BY_UF`), and `_NEIGHBOURS_SQL`, `_NEIGHBOUR_TOLERANCE_DEG`, `_SUBDIVIDE_MAX_VERTICES` (move them from `endpoints/municipalities.py` into this module and import them back there, so `/context` and `/profile` share one definition).
- Produces:
  - `shape_map(proj: Proj, self_row: dict, polygon_rows: list[dict], neighbour_codes: set[str], state_rows: list[dict], nearest_city: dict | None, in_scope: Callable[[str], bool]) -> dict`: the `map` object below. Pure; unit-tested with fake rows.
  - `load_place(cur, self_row: dict) -> dict`: `{"centroid", "nearest_city", "capital", "map", "inset"}`.
  - `_INSET_CACHE: dict[str, dict]` per UF: `{"proj": Proj, "state": svg_path}`.

`map` object:

```jsonc
{ "viewbox": "0 0 760 560",
  "self": {"ibge_code", "name", "d"},
  "neighbours": [{"ibge_code", "name", "uf", "d", "in_scope"}],
  "others": [{"ibge_code", "name", "uf", "d"}],
  "states": [{"uf", "d"}],                     // UF borders inside the frame, only when the frame spans >1 UF
  "labels": [{"text", "x", "y", "kind"}],
  "points": {"self": [x, y], "nearest_city": [x, y] | null},   // null when the seat falls outside the viewport
  "scale": {"km", "px"} }
```

`inset`: `{"viewbox": "0 0 220 150", "state", "region", "self", "self_point", "capital_point"}` (region = union of the immediate region, as in the mock; `capital_point` null for a capital).

Queries (one round-trip each):
1. Neighbours via `_NEIGHBOURS_SQL`; then `ST_Extent` of self + neighbours → `frame_from_bbox` → `Proj.fit(..., 760, 560, pad=0)`.
2. Polygons: every municipality whose `geometry && ST_MakeEnvelope(viewport_bbox, 4326)`, selecting `ibge_code, municipality_name, uf, ST_Area(geometry)`, `ST_AsSVG(ST_SimplifyPreserveTopology(ST_Affine(geometry, a,0,0,e,xoff,yoff), 0.5), 0, 1)` and `ST_X`/`-ST_Y` of `ST_PointOnSurface` of the projected geometry.
3. State borders: same filter, `ST_AsSVG(ST_Boundary(ST_Union(projected)), 0, 1)` grouped by `uf`, skipped when one UF.
4. Inset base per UF (cached): `ST_Extent` + `ST_SimplifyPreserveTopology(ST_Union(COALESCE(geometry_overview, geometry)), 0.01)` → `Proj.fit(..., 220, 150, pad=6)` → path; per municipality: self and region paths with tolerance 0.3 px.

- [ ] **Step 1: Write the failing unit tests for `shape_map`** — self excluded from `others`; neighbour from another UF gets `in_scope` from the callable and label "Sengés (PR)"; `states` empty for a one-UF frame; `nearest_city` point `None` outside 0..760 × 0..560.
- [ ] **Step 2: Run** → FAIL (no `shape_map`).
- [ ] **Step 3: Implement `shape_map` and `load_place`.** `in_scope` is `_is_enabled_map_ibge_code` from the endpoint module, passed in by the caller to avoid a circular import.
- [ ] **Step 4: Run unit tests** → PASS; `python -m pytest tests/unit/endpoints/test_municipality_context.py --no-cov -p no:cacheprovider -q` still PASS after moving `_NEIGHBOURS_SQL`.
- [ ] **Step 5: Add DB integration tests and run them**

```python
def test_itabera_place(cur):
    place = load_place(cur, self_row(cur, "3521705"))
    assert place["nearest_city"]["name"] == "Itapeva"
    assert place["capital"]["name"] == "São Paulo"
    assert place["capital"]["km"] == pytest.approx(257.9, abs=5)   # centroid vs city point
    names = {n["name"] for n in place["map"]["neighbours"]}
    assert {"Itapeva", "Itaí", "Riversul", "Itararé", "Coronel Macedo", "Itaporanga"} <= names
def test_itarare_has_out_of_scope_parana_neighbour(cur):   # 3523206 ↔ Sengés 4126306
    nb = {n["ibge_code"]: n for n in load_place(cur, self_row(cur, "3523206"))["map"]["neighbours"]}
    assert nb["4126306"]["uf"] == "PR" and nb["4126306"]["in_scope"] is False
@pytest.mark.parametrize("code", ["3521705", "3136306", "3548807", "3170206"])
def test_map_payload_under_60_kb_and_fast(cur, code):
    t0 = time.perf_counter(); place = load_place(cur, self_row(cur, code))
    assert len(json.dumps(place["map"])) < 60_000
    assert time.perf_counter() - t0 < 3.0          # uncached, local Docker; inset cache warmed first
def test_sao_paulo_capital_none_and_reference_none(cur):   # 3550308
```

Expected: PASS. If a size or time assertion fails, adjust the simplify tolerance (spec leaves it to the builder) and record the ruling with the measured numbers.

- [ ] **Step 6: Commit**

```bash
git add cp2b-workspace/NewLook/backend/app/services/municipality_profile.py cp2b-workspace/NewLook/backend/app/api/v1/endpoints/municipalities.py cp2b-workspace/NewLook/backend/tests/unit/services/test_municipality_profile.py cp2b-workspace/NewLook/backend/tests/integration/test_municipality_profile_db.py
git commit -m "feat(profile): render the location map and state inset in postgis"
git status
```

### Task 5: The endpoint

**Files:**
- Modify: `cp2b-workspace/NewLook/backend/app/api/v1/endpoints/municipalities.py` (new route next to `/{ibge_code}/context`)
- Modify: `cp2b-workspace/NewLook/backend/app/services/municipality_profile.py` (`build_profile`)
- Test: `cp2b-workspace/NewLook/backend/tests/unit/endpoints/test_municipality_profile.py`

**Interfaces:**
- Consumes: Tasks 3–4 loaders.
- Produces:
  - `build_profile(conn, ibge: str, in_scope: Callable[[str], bool]) -> dict | None` (None = unknown code). Payload keys: `ibge_code, name, uf, regions{immediate{code,name}, intermediate{code,name}}, place, people, land, production, available{people, land, production, energy}`. `energy` = N4 not null in `_CP2B_VIEW` (false when the view does not exist).
  - `GET /api/v1/municipalities/{ibge_code}/profile`: 422 unless 7 digits; 404 unknown; 500 with logged error otherwise; served through `cached_json_response(request, f"municipality-profile:{ibge_code}", build, ttl=6 * 3600)` (public).

- [ ] **Step 1: Write the failing endpoint tests** (monkeypatch `build_profile`, same `TestClient` pattern as `test_municipality_context.py`):

```python
def test_rejects_non_seven_digit_code(client): assert client.get(URL.format("12345")).status_code == 422
def test_unknown_code_is_404(client, patch_build_none): ...
def test_returns_payload_and_etag(client, patch_build_itabera):
    r = client.get(URL.format("3521705")); assert r.status_code == 200 and "etag" in r.headers
def test_second_request_is_served_from_cache(client, counting_build): ...   # build called once
def test_build_error_is_500_without_leaking(client, patch_build_raises): ...
```

Plus `build_profile` unit tests with a fake connection: all loaders empty → every section `None`, every flag `False`; N4 present → `energy` True.

- [ ] **Step 2: Run** — `python -m pytest tests/unit/endpoints/test_municipality_profile.py --no-cov -p no:cacheprovider -q` → FAIL (404 route missing).
- [ ] **Step 3: Implement `build_profile` and the route.**
- [ ] **Step 4: Run** → PASS; then the whole unit suite: `python -m pytest tests/unit --no-cov -p no:cacheprovider -q > <workspace>/unit.txt; tail -3 <workspace>/unit.txt` → 0 failed.
- [ ] **Step 5: Live check in Docker** — restart `cp2b-backend-dev`; `curl -s localhost:8000/api/v1/municipalities/3521705/profile | python -m json.tool | head -40` and the same for 3523206, 3170206, 3520426, 3550308, 9999999 (404), 12345 (422). Expected: Itaberá values equal Task 3/4 assertions; 404/422 as stated.
- [ ] **Step 6: Commit**

```bash
git add cp2b-workspace/NewLook/backend/app/api/v1/endpoints/municipalities.py cp2b-workspace/NewLook/backend/app/services/municipality_profile.py cp2b-workspace/NewLook/backend/tests/unit/endpoints/test_municipality_profile.py
git commit -m "feat(api): add the municipality profile endpoint"
git status
```

### Task 6: Contact sheet for visual review

**Files:**
- Create: `cp2b-workspace/NewLook/backend/scripts/render_profile_maps.py`
- Test: `cp2b-workspace/NewLook/backend/tests/unit/test_render_profile_maps.py`

**Interfaces:**
- Consumes: `build_profile` (Task 5).
- Produces: `render_sheet(profiles: list[dict]) -> str` (one HTML page: per municipality, the hero map with the mock's classes `m-self`, `m-nb`, `m-other`, `m-lbl`, `m-lbl-o`, `m-self-lbl`, the scale bar and the inset); CLI `python scripts/render_profile_maps.py --codes ... --out <file>` with a default list of 20.

Default list (20): 3521705 Itaberá, 3522406 Itapeva, 3552205 Sorocaba, 3550308 São Paulo, 3548807 São Caetano do Sul, 3509502 Campinas, 3523206 Itararé, 3520426 Ilha Comprida, 3520400 Ilhabela, 3541406 Presidente Prudente, 3106200 Belo Horizonte, 3136306 João Pinheiro, 3170206 Uberlândia, 3170107 Uberaba, 3143302 Montes Claros, 3127701 Governador Valadares, 3167202 Sete Lagoas, 3144805 Nova Lima, 3170404 Unaí, 3118601 Contagem.

- [ ] **Step 1: Failing test** — `render_sheet([itabera_fixture])` contains `<svg viewBox="0 0 760 560"`, the self label "Itaberá", "20 km" and no `None`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (inline CSS copied from `template3.html` map classes; output goes to the scratchpad, never into the repo). **Step 4: Run** → PASS.
- [ ] **Step 5: Render the 20 maps from the Docker DB and review them**, then show the sheet to Lucas. Check for: labels overlapping each other, labels covering the capital corner or inset corner, empty frames, missing UF borders. Any rule change goes back into Task 1's tests first (RED → GREEN).
- [ ] **Step 6: Commit**

```bash
git add cp2b-workspace/NewLook/backend/scripts/render_profile_maps.py cp2b-workspace/NewLook/backend/tests/unit/test_render_profile_maps.py
git commit -m "test(profile): add a contact sheet script for map review"
git status
```

### Finish

- Lint: `black --check`, `isort --check-only`, `flake8 --max-line-length 100 --extend-ignore=E203,W503` on touched files.
- Whole-branch review (fresh reviewer), fixes TDD.
- PR body in the repo template (English), Tests section with real result lines; title `feat(api): add the municipality profile endpoint`.
- Deploy is code only: `git pull`, `pm2 restart pilar-backend --update-env`, then `curl -s localhost:8001/api/v1/municipalities/3521705/profile | head -c 400`. No migration, no data.
