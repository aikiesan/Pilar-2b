# Perfil municipal PR 5b: region and ranking pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the immediate-region pages (`/municipalities/region/<slug>`, SP + MG) and the SP ranking page (`/municipalities/ranking/sp`), link them from the profiles, and list them in the sitemap.

**Architecture:**
- **Backend:** one new read, `GET /api/v1/municipalities/regions/{code}/map`. It returns the region's map only, framed on the envelope of its members and drawn with the profile map machinery.
- **Frontend:** every list, total and rank comes from the 5a directory through `municipalityIndex()`. Regions are grouped from the index on the frontend, and the frontend builds every address.

**Tech Stack:** FastAPI + psycopg2 + PostGIS; Next.js 16 App Router, next-intl, Jest; pytest.

**Spec:** `docs/superpowers/specs/2026-11-29-perfil-municipal-pr5b-design.md` (Portuguese; approved 2026-11-29). Parent: `docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md`.

## Global Constraints

- **MG ranking:** `/municipalities/ranking/mg` → 404. It is never in the sitemap and never linked. `RANKING_UFS = ['SP']`.
- **Region map frame:** the envelope (`ST_Extent`) of all the region's municipalities. Every member lies fully inside the viewport.
- **Order:** directory rank position ascending (ties share the number), then population descending (null last), then name with `localeCompare(…, 'pt-BR')`. Rows without N4 go last, ordered by population then name.
- **Absent is not zero:**
  - Null N4 shows `municipality_profile.og.no_data` ("Sem dado CP2b").
  - With no N4 among the members, there is no methane total.
  - With partial N4, the total comes with an "N sem dado" note.
  - The population total appears only when every member has one.
- **"Sem dado" follows the data, not the state.** Only the ranking page and the ranking links are gated by `RANKING_UFS`.
- **Codes and addresses:** the backend serves codes and names; slugs are built only in the frontend. The region slug is `municipalitySlug(regionName, regionCode)`, e.g. `itapeva-sp`.
- **Pages:** ISR like the profiles: `revalidate = 3600`, `dynamicParams = true`, empty `generateStaticParams`. Paths are the same in both languages. Canonical and hreflang (`pt-BR`, `en`, `x-default`) via `publicUrl`. The production basePath is `/pilar2b`.
- **i18n:** new namespaces `region_page` and `ranking_page` in `messages/pt-BR.json` and `messages/en.json`; `npm run i18n:check` passes.
- **Out of scope:** no data or migration changes; production gets data only through loaders.
- **Commits:** Lucas commits. Use English Conventional Commits, title ≤ 72 characters, lowercase after the colon, no AI attribution. Never commit `next-env.d.ts`.
- **Test commands:**
  - Backend: `docker exec cp2b-backend-dev sh -c 'cd /app && python -m pytest <path> -q -p no:cacheprovider --no-cov'`. DB tests add `TEST_DATABASE_URL=$DATABASE_URL`.
  - Frontend: `MSYS_NO_PATHCONV=1 docker exec cp2b-frontend-dev npx jest --ci <pattern>`.
  - After adding new frontend files, run `docker restart cp2b-frontend-dev`.

## Review Focus

1. **Region names with accents or apostrophes:** every region's slug resolves back to that region, and the profile chip links to the same address. Task 3 tests a round trip over all regions.
2. **Map endpoint failing or slow:** if it times out, 500s or a region has no geometry, the region page still renders its numbers and table, without the map. Covered in Task 4.
3. **Index unavailable while a region or ranking page renders:** the page throws, so ISR keeps the last good version. It never renders an empty table as if it were real. Covered in Tasks 4 and 5.
4. **Profile missing from the index, or index null:** the region chip stays plain text, the profile renders, and an SP profile's ranking link still appears. Covered in Task 6.
5. **MG region page:**
   - no ranking column and no link to `/ranking/mg`;
   - "Sem dado CP2b" in the methane cells and no methane total;
   - members still link to their profiles.

   Covered in Task 4.

---

### Task 0: Docker on this worktree, docs in place

**Files:**
- Create: `C:/Users/Lucas/AppData/Local/Temp/claude/3044de0db6c627e7/0feaa832-1973-4e8a-a6ad-9e6c5c26179b/scratchpad/compose.profile-region.yml`, the same as `compose.profile-directory.yml` with every `A:/Pilar-2b-profile-directory` replaced by `A:/Pilar-2b-profile-region`.
- Already in the worktree: the spec and this plan.

- [ ] **Step 1:** Recreate the dev stack from `A:/Pilar-2b-limpo/cp2b-workspace/NewLook` with `docker compose -p p2b_test -f docker-compose.yml -f <override> up -d --force-recreate --renew-anon-volumes backend frontend`.
  - Expected: `curl -s localhost:8000/api/v1/municipalities/directory?uf=SP` returns 645 rows, and `localhost:3006/pt-BR/municipalities/itabera-sp` returns 200.
- [ ] **Step 2: Baselines.** Run the backend unit suite and the frontend jest suite, and record the counts in the ledger.
  - Expected: 1612 passed / 158 suites, 1529 tests (main at 544db51).
- [ ] **Step 3: Commit (Lucas).** `docs(profile): design and plan for region and ranking pages`

### Task 1: Labels for many members, corners optional

**Files:**
- Modify: `cp2b-workspace/NewLook/backend/app/services/profile_map.py` (`place_labels`, `Feature` kinds)
- Test: `cp2b-workspace/NewLook/backend/tests/unit/services/test_profile_map.py`

**Interfaces:**
- Produces:
  - `place_labels(features, self_uf, w=MAP_W, h=MAP_H, city=None, reserve_corners: bool = True) -> list[dict]`.
  - `Feature.kind` accepts `"member"`. Members are labelled in descending-area order, after `self` (when there is one) and before `neighbour` and `other`. The label `kind` is `"member"`.

- [ ] **Step 1: Write the failing tests.**
  - `test_member_kind_is_labelled`: two non-overlapping member features → two labels with `kind == "member"`.
  - `test_corners_reserved_by_default`: a member whose point sits at `(40, MAP_H - 60)` (inside the inset block) gets no label with the default arguments.
  - `test_corners_free_when_not_reserved`: the same feature with `reserve_corners=False` gets a label.
  - `test_profile_labels_unchanged`: an existing profile fixture produces the same labels as before.
- [ ] **Step 2: Run them.** Expected: the first three FAIL (unknown kind / missing kwarg); the fourth passes.
- [ ] **Step 3: Implement.** `reserve_corners=False` empties the two corner rectangles (capital top right, inset bottom left). The scale-bar corner stays reserved.
- [ ] **Step 4: Run** `tests/unit/services/test_profile_map.py`. Expected: all pass.
- [ ] **Step 5: Commit (Lucas).** `feat(map): member labels and optional corner reservations`

### Task 2: Region map endpoint

**Files:**
- Create: `cp2b-workspace/NewLook/backend/app/services/region_map.py`
- Modify: `cp2b-workspace/NewLook/backend/app/api/v1/endpoints/municipalities.py`. Declare the new route **before** any `/{ibge_code}/…` route, so `regions` is never read as a code.
- Test:
  - `tests/unit/endpoints/test_region_map.py`
  - `tests/unit/services/test_region_map.py`
  - `tests/integration/test_region_map_db.py`

**Interfaces:**
- Consumes:
  - from `profile_map`: `frame_from_bbox`, `Proj`, `scale_bar`, `place_labels(…, reserve_corners=False)`, `Feature`;
  - from `municipality_profile`: `_FRAME_CTE`, `_STATES_SQL` and `_frame_params`. Import them; don't copy them.
- Produces:
  - `build_region_map(conn, code: str) -> dict | None`, where the dict is `{"region": {"code", "name", "uf"}, "map": {"viewbox", "members", "others", "states", "labels", "scale"}}`.
    - Members and others are `{"ibge_code", "name", "d"}`; others also carry `"uf"`.
    - It returns None when no municipality has that `immediate_region_code`, or when the members have no geometry.
  - The endpoint is `GET /api/v1/municipalities/regions/{code}/map`:
    - not `^\d{6}$` → 422;
    - `code[:2]` not in `_MAP_ENABLED_UF_PREFIXES` → 404;
    - None from the build → 404;
    - otherwise `cached_json_response(request, f"region-map:{code}", build, ttl=6 * 3600)`.
- **Polygon query:** a region-specific query on top of `_FRAME_CTE`.
  - Members get `ST_AsSVG(ST_SimplifyPreserveTopology(p, %(tol_near)s), 0, 0)`; others get `tol_far`.
  - It also returns the label inputs `_POLYGONS_SQL` returns: `lx`, `ly`, `area`, `bw`, `top`, `bottom`.
  - Run `_STATES_SQL` with `self_uf` = the region's UF only when the frame shows more than one UF, the same rule as `_load_map`.

- [ ] **Step 1: Write the failing endpoint tests.** Use a fake `build_region_map` via monkeypatch, as in `test_municipality_directory.py`.
  - `test_bad_code_422` (`35000`, `abcdef`);
  - `test_out_of_scope_404` (`410001`, PR);
  - `test_unknown_region_404` (build → None);
  - `test_returns_body_and_caches` (200, body as given, a second call doesn't rebuild).
- [ ] **Step 2: Write the failing service unit test.** `test_shape_splits_members_and_others`: a fake cursor yields a member row and an other row; the output has one `members` entry and one `others` entry (with `uf`), and every member label has kind `member`.
- [ ] **Step 3: Write the failing DB tests.**
  - `test_itapeva_members_complete`: for `350004`, the `members` codes equal `SELECT ibge_code FROM municipalities WHERE immediate_region_code = '350004'`.
  - `test_members_inside_viewport`: parse every number pair in each member `d` (absolute SVG). Every x is in `[-1, 761]` and every y in `[-1, 561]`.
  - `test_border_region_has_states`: `350004` (Itapeva, which borders Paraná) has a non-empty `states`. If the local data disagrees, pick a region with a member bordering another UF and ledger the choice.
  - `test_unknown_region_none`: `359999` → None.
- [ ] **Step 4: Run them.** Expected: all FAIL (module or route missing).
- [ ] **Step 5: Implement** the service, then the endpoint.
- [ ] **Step 6: Run** the three files (DB with `TEST_DATABASE_URL`), then the whole unit suite, then `black . --check`, `isort . --check-only` and `flake8 app/ --max-line-length=100 --extend-ignore=E203,W503`. Expected: all green; `curl localhost:8000/api/v1/municipalities/regions/350004/map` returns 200 and `…/regions/410001/map` returns 404.
- [ ] **Step 7: Commit (Lucas).** `feat(api): region map framed on all its municipalities`

### Task 3: Regions from the index, ranking order, map loader

**Files:**
- Create:
  - `cp2b-workspace/NewLook/frontend/src/lib/regionIndex.ts`
  - `cp2b-workspace/NewLook/frontend/src/lib/regionMap.ts`
- Test:
  - `src/lib/__tests__/regionIndex.test.ts`
  - `src/lib/__tests__/regionMap.test.ts`

**Interfaces:**
- Consumes: `IndexEntry` and `municipalityIndex()` from `lib/municipalityIndex`; `municipalitySlug` from `lib/municipalitySlug`.
- Produces from `regionIndex.ts`:
  - `RANKING_UFS = ['SP'] as const` and `hasRanking(uf: string): boolean`.
  - `interface RegionTotals { count: number; population: number | null; n4: number | null; n4Missing: number }`
  - `interface Region { code: string; name: string; uf: string; slug: string; members: IndexEntry[]; totals: RegionTotals; lastUpdated: string | null }`. The members are sorted by `compareRanked`; `lastUpdated` is the members' max.
  - `regionsFrom(entries: IndexEntry[]): Region[]`. It skips entries without `regionCode` or `regionName`; regions are sorted by name.
  - `regionPath(region: Pick<Region, 'slug'>): string` returns `/municipalities/region/<slug>`, and `rankingPath(uf: string): string` returns `/municipalities/ranking/<uf lowercase>`.
  - `compareRanked(a: IndexEntry, b: IndexEntry): number`, the Global Constraints order.
  - `regionBySlug(regions: Region[], slug: string): Region | undefined`.
- Produces from `regionMap.ts`:
  - `interface RegionMapData { region: { code; name; uf }; map: { viewbox: string; members: MapShape[]; others: MapShape[]; states: { uf: string; d: string }[]; labels: MapLabel[]; scale: { km: number; px: number } } }`. Reuse `MapShape` and `MapLabel` from `profileData`, extending the label kind with `'member'`.
  - `regionMapFrom(body: unknown): RegionMapData | null`.
  - `loadRegionMap(code: string): Promise<RegionMapData | null>`, which reads `/municipalities/regions/${code}/map` with `serverGetJson` and `timeoutMs: 10000`.

- [ ] **Step 1: Write the failing tests** (`regionIndex.test.ts`). Build entries with a `row()` helper like the one in `municipalityIndex.test.ts`.
  - `groups by region and builds the slug`: two Itapeva entries (`350004`) plus one other → 2 regions, and Itapeva's slug is `itapeva-sp`.
  - `round-trips every slug`: names `"Santa Bárbara d'Oeste"` and `"São João da Boa Vista"`; `regionBySlug(regions, r.slug) === r` for each.
  - `totals: no N4 → null, partial → sum and missing count, population only when complete`.
  - `orders by position, then population, then name`: positions `[3, 1, 1, null]` with populations to break the tie; unranked last. Two equal positions with equal population are ordered by `localeCompare('pt-BR')` (`Ábaco` before `Bauru`).
  - `ranking only for SP`: `hasRanking('SP')` is true; `hasRanking('MG')` and `hasRanking('sp')` are false. `rankingPath('SP') === '/municipalities/ranking/sp'`.
- [ ] **Step 2: Write the failing tests** (`regionMap.test.ts`).
  - `parses a body`: a minimal valid body maps to `RegionMapData`.
  - `null for a body without map.members`.
  - `asks the region path with a 10 s timeout`: mock `serverGetJson`, expect `('/municipalities/regions/350004/map', { timeoutMs: 10000 })`.
- [ ] **Step 3: Run them.** Expected: FAIL (modules missing).
- [ ] **Step 4: Implement** both modules.
- [ ] **Step 5: Run them.** Expected: PASS.
- [ ] **Step 6: Commit (Lucas).** `feat(profile): group the directory into regions with ranking order`

### Task 4: Region page

**Files:**
- Create:
  - `cp2b-workspace/NewLook/frontend/src/components/municipality/profile/RegionMap.tsx`
  - `cp2b-workspace/NewLook/frontend/src/app/[locale]/municipalities/region/[slug]/page.tsx`
- Modify: `messages/pt-BR.json`, `messages/en.json` (namespace `region_page`)
- Test:
  - `src/components/municipality/profile/__tests__/RegionMap.test.tsx`
  - `src/app/[locale]/municipalities/region/[slug]/__tests__/page.test.tsx`

**Interfaces:**
- Consumes: Task 3 (`municipalityIndex`, `regionsFrom`, `regionBySlug`, `hasRanking`, `rankingPath`, `loadRegionMap`); `municipalityPath`; `publicUrl`; `Breadcrumb` and `navCrumbs`; `StatTile` and `Card` from `ProfileVisuals`.
- Produces:
  - `RegionMap({ map, title }: { map: RegionMapData['map']; title: string })`. It draws others in grey, members in the terra fill, states as lines, labels and the scale bar, with an `<svg role="img">` and a `<title>`.
  - The page exports `revalidate`, `dynamicParams`, `generateStaticParams`, `generateMetadata` and the default page.
- **Page behaviour:**
  - The page shows breadcrumbs `Início › Municípios › Região de <name>`, the eyebrow "Região imediata · <estado>" and the h1 "Região de <name> (<UF>)".
  - **Stat tiles:** municipalities; population (only when complete); methane total. With partial N4, the total carries a `t('n4_missing', {count})` note. With no N4, it shows "Sem dado CP2b".
  - **Map:** shown only when `loadRegionMap` returns data.
  - **Table:** municipality (link to the profile), population, N4/year (or "Sem dado CP2b"), and a position column.
    - The column appears when **any member has a rank**, so it follows the data (spec 5.8).
    - A position reads "164º de 645" (reuse the profile's ordinal wording). It links to `rankingPath(uf)` only when `hasRanking(uf)`; otherwise it is plain text.
- **Errors:** an unknown slug → `notFound()`. A null index → throw `Error('municipality index unavailable')`.
- **Metadata:**
  - title `t('meta.title', { name, uf })` = "Região de Itapeva (SP): municípios, população e potencial de biogás | CP2b";
  - description from the data;
  - canonical and alternates as on the profile.
- **JSON-LD:** `BreadcrumbList` plus `ItemList`, with `itemListElement` = the members' profile URLs in table order.

- [ ] **Step 1: Write the failing component test.** `RegionMap` renders one path per member and per other, the labels' text, and the `<title>`.
- [ ] **Step 2: Write the failing page tests.** Mock `municipalityIndex` and `loadRegionMap`, and mock client components as `metadata.test.ts` does.
  - `renders the SP region: tiles, map, rows linking profiles and ranking`;
  - `MG region: no position column, no /ranking link, "Sem dado CP2b", no methane total, rows still link profiles` (Review Focus 5);
  - `ranked members in a state without ranking show positions as plain text, never a /ranking link` (MG entries given ranks);
  - `renders without the map when the map read fails` (`loadRegionMap` → null) (Review Focus 2);
  - `unknown slug calls notFound`;
  - `throws when the index is unavailable` (Review Focus 3);
  - `metadata: title, canonical, en alternate`;
  - `JSON-LD ItemList lists the members in table order`.
- [ ] **Step 3: Run them.** Expected: FAIL (modules missing).
- [ ] **Step 4: Implement** the component, the page and the i18n keys (both languages, same keys).
- [ ] **Step 5: Run** the two test files, then `npm run i18n:check` and `npm run typecheck`. Expected: all pass. Then run `docker restart cp2b-frontend-dev`; `localhost:3006/pt-BR/municipalities/region/itapeva-sp` returns 200 with the map, `…/region/uberlandia-mg` returns 200 with no position column, and `…/region/nao-existe-sp` returns 404.
- [ ] **Step 6: Commit (Lucas).** `feat(profile): immediate region pages with map and municipalities`

### Task 5: Ranking page

**Files:**
- Create: `cp2b-workspace/NewLook/frontend/src/app/[locale]/municipalities/ranking/[uf]/page.tsx`
- Modify: `messages/pt-BR.json`, `messages/en.json` (namespace `ranking_page`)
- Test: `src/app/[locale]/municipalities/ranking/[uf]/__tests__/page.test.tsx`

**Interfaces:**
- Consumes: Task 3 (`municipalityIndex`, `hasRanking`, `compareRanked`, `regionsFrom`, `regionPath`); `municipalityPath`.
- Produces: the page and its metadata.
- **Which ranking exists:** the param must be lowercase. `uf.toUpperCase()` must satisfy `hasRanking`, and the param must equal `uf.toLowerCase()`. Anything else → `notFound()`. A null index → throw.
- **Rows:** the state's index entries sorted by `compareRanked`. Ranked rows show `rank.position` (ties show the same number). Unranked rows come after a `t('no_data_heading')` heading ("Sem dado CP2b"), with no position.
- **Columns:** position, municipality (link to the profile), immediate region (link to `regionPath`), N4/year, population.
- **Metadata:** title "Ranking de potencial de biogás dos municípios de São Paulo | CP2b"; canonical and alternates. **JSON-LD:** `BreadcrumbList` plus `ItemList` (ranked rows in order).

- [ ] **Step 1: Write the failing tests.**
  - `sp lists ranked rows by position with ties sharing the number`: two rows with position 620 both show "620º".
  - `unranked rows come last under the no-data heading`.
  - `rows link to the profile and to the region page`.
  - `mg, SP and xx call notFound`.
  - `throws when the index is unavailable` (Review Focus 3).
  - `metadata title and canonical`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the page and the i18n keys.
- [ ] **Step 4: Run** the test file, `npm run i18n:check` and `npm run typecheck`. Expected: pass. Live: `localhost:3006/pt-BR/municipalities/ranking/sp` returns 200 with 645 rows and Itaberá at 164º; `…/ranking/mg` returns 404.
- [ ] **Step 5: Commit (Lucas).** `feat(profile): state ranking page for sao paulo`

### Task 6: Links from the profile

**Files:**
- Modify:
  - `cp2b-workspace/NewLook/frontend/src/lib/regionIndex.ts` (add `profileNetworkLinks`)
  - `src/components/municipality/profile/PlaceHero.tsx` (chip `href?`)
  - `src/app/[locale]/municipalities/[slug]/page.tsx`
  - the energy rank item renderer (`EnergySection.tsx` items accept `href?`)
  - `messages/*.json` (`municipality_profile.kpi.rank_link`)
- Test:
  - `src/lib/__tests__/regionIndex.test.ts` (extend)
  - `src/components/municipality/profile/__tests__/PlaceHero.test.tsx` (create or extend)
  - `src/app/[locale]/municipalities/[slug]/__tests__/metadata.test.ts` (add the `municipalityIndex` mock)

**Interfaces:**
- Produces: `profileNetworkLinks(ibge: string, uf: string, index: MunicipalityIndex | null): { regionHref: string | null; rankingHref: string | null }`.
  - `regionHref` is the region path of the index entry with that ibge. It is null when the index is null, the entry is missing, or the entry has no region.
  - `rankingHref` is `rankingPath(uf)` when `hasRanking(uf)`, otherwise null. It doesn't depend on the index.
- **Page wiring:**
  - The profile loads `municipalityIndex()` alongside its other reads. A rejected or null index means no region link.
  - The immediate-region chip gets `href = regionHref`.
  - When `rankingHref` is set and the profile has a rank, two things link to it:
    - a link `t('kpi.rank_link', { state })` ("Ver o ranking de São Paulo") under the KPI rank tile;
    - the energy rank item.

- [ ] **Step 1: Write the failing tests.**
  - `profileNetworkLinks: SP entry → both hrefs; MG entry → region only; null index → SP ranking only` (Review Focus 4);
  - `PlaceHero renders a chip with href as a link and without it as text`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the helper, the chip `href` and the page wiring. In `metadata.test.ts`, mock `@/lib/municipalityIndex` so the existing test keeps passing.
- [ ] **Step 4: Run** the profile-related jest tests (`municipalities/\[slug\]`, `PlaceHero`, `regionIndex`, `EnergySection`) and the typecheck. Expected: pass. Live: Itaberá's region chip links to `/pt-BR/municipalities/region/itapeva-sp`, and its rank links to `/pt-BR/municipalities/ranking/sp`. Uberlândia has a region link and no ranking link.
- [ ] **Step 5: Commit (Lucas).** `feat(profile): link profiles to their region and state ranking`

### Task 7: Sitemap

**Files:**
- Modify: `cp2b-workspace/NewLook/frontend/src/app/sitemap.ts`
- Test: `src/app/__tests__/sitemap.test.ts` (extend)

**Interfaces:**
- Consumes: `regionsFrom`, `regionPath`, `rankingPath`, `RANKING_UFS`; `municipalityIndex()` (already read there).

- [ ] **Step 1: Write the failing tests.**
  - `lists every region in both languages dated by its newest member`.
  - `lists the SP ranking in both languages dated by updated_through, and never MG`. Assert that no URL contains `/ranking/mg`.
  - `without the index: SP ranking at 2026-10-14, no region URLs, every profile still listed`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the sitemap tests. Expected: pass. Live `/sitemap.xml`: 123 region URLs × 2 languages, plus the SP ranking × 2.
- [ ] **Step 5: Commit (Lucas).** `feat(seo): region and ranking pages in the sitemap`

### Task 8: Finish

- [ ] **Step 1: Full gates.**
  - Frontend: jest, typecheck, eslint (0 errors; no warnings in touched files), `npm run i18n:check`.
  - Backend: the unit suite plus the region and directory DB tests; black, isort and flake8.
  - Record the counts.
- [ ] **Step 2: Production build** in `/tmp/b` (copy of the frontend; `NODE_ENV=production npx next build`). Expected: exit 0; the region and ranking routes are listed. Serve it with `next start` on a free port, and check that `/pilar2b/pt-BR/municipalities/region/itapeva-sp` and `/pilar2b/pt-BR/municipalities/ranking/sp` return 200 and `/ranking/mg` returns 404.
  - Never `pkill -f next` inside the container: it kills the dev server and restarts the container.
- [ ] **Step 3: E2E smoke** as in PR 5a, judged on `[public]` Chromium. Expected: i18n 25/25. The a11y failures stay limited to the known header/nav baseline.
- [ ] **Step 4: Final review.** A fresh reviewer on the most capable model reviews the whole branch, with this plan, the spec and the ledger rulings. Then one fix pass, test-first.
- [ ] **Step 5: Handoff to Lucas.**
  - per-task commit commands, push and the PR body (repo template, English);
  - `/code-review https://github.com/aikiesan/Pilar-2b/pull/<n> --comment`;
  - the Docker check;
  - deploy order: backend first. Without the map endpoint, region pages simply render without the map.
