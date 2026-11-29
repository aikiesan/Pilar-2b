# Municipal profile PR 5a (directory, sitemap dates, share image) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve a compact municipality directory with state rank and real "data changed" dates, use those dates in the sitemap, and give the share image the municipality's map with a content-marked, year-long cache.

**Architecture:**
- **Backend:** a new service, `app/services/municipality_directory.py`. Pure shaping functions plus one SQL loader, behind a thin `GET /municipalities/directory` endpoint cached with `cached_json_response`.
- **Frontend:** a new `lib/municipalityIndex.ts` reads it. Only the sitemap consumes it in 5a; `municipalityDirectory` stays on `/names`.
- **Share image:** a new `lib/shareImage.ts` computes the content mark and picks the cache header. The route draws the outlines that `/profile` already serves.

**Tech Stack:** FastAPI + psycopg2 (pytest, `TestClient`, `-m database` integration), Next.js 16 App Router (ISR, `next/og` `ImageResponse`), Jest in Docker.

**Spec:** `docs/superpowers/specs/2026-11-29-perfil-municipal-pr5a-design.md`, which builds on `docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md`. Until Task 0 copies them in, they live in the scratchpad: `…/scratchpad/2026-11-29-perfil-municipal-pr5a-design.md` and this plan.

## Global Constraints

- **Commits:** Lucas makes every commit, push and merge. The executor hands him the commands. Conventional Commits in English, title ≤ 72 characters, lowercase after the colon, no AI attribution. The PR body uses the repo template, in English. Never commit `next-env.d.ts` or `CONTINUAR_PERFIL.md`.
- **Never `next build` inside `/app`.** Build in a copy: `/tmp/b`, via tar, excluding `node_modules` and `.next`.
- **Databases:** never touch `cp2b_db`, `cp2b_web` or `arqueia*`. No manual INSERT or UPDATE anywhere. 5a needs no migration and no load.
- **Directory fields, closed set:** `ibge_code, name, uf, immediate_region_code, immediate_region, population, n4, rank{position,of}, last_updated`, plus top-level `updated_through`. No residues, neighbours or geometry. No `slug`: the frontend builds it with `municipalitySlug`.
- **`n4`:** the `ch4_cp2b_n4_m3_year` column of the view `municipality_cp2b_map` (`_CP2B_VIEW`). It is `null` outside coverage, and a served `0` stays `0`.
- **`rank`:** must equal `_RANK_SQL` in `endpoints/municipalities.py`: `rank() OVER (ORDER BY ch4_cp2b_n4_m3_year DESC)` within the state (`ibge_code / 100000`), over rows with non-null N4. Ties share a position. `null` when `n4` is `null`.
- **`last_updated`:** the latest of two dates, as a UTC day `YYYY-MM-DD`:
  - `max(staging.ingest_runs.created_at)` over `PROFILE_SOURCES` where `promoted_at IS NOT NULL`. Use `created_at`, never `promoted_at`.
  - `max(municipality_cp2b_potential.loaded_at)` for that municipality.

  `null` when both are absent. A missing table is skipped, never an error.
- **`PROFILE_SOURCES`:** `ibge_censo_idade`, `ibge_censo_situacao`, `ibge_censo_historico`, `mapbiomas_cobertura`, plus the PAM/PPM source ids that `municipality_profile.load_production` reads. Confirm those against the local `staging.ingest_runs` and `municipality_timeseries.source_id`.
- **Sitemap fallback date:** `'2026-10-14'`. Never "now", and the sitemap never loses a URL because of the directory.
- **Share-image mark:** 8 lowercase hex characters, FNV-1a 32-bit over `` `${methodVersion ?? ''}|${n4 === null ? 'none' : n4}|${name}` ``. One function, used by both the metadata and the route.
- **Share-image cache headers:**
  - mark matches: `Cache-Control: public, max-age=31536000, immutable`;
  - mismatch or missing `v`: `Cache-Control: public, max-age=300`.
- **Share-image map:** self in `terra-600` `#00573A`, neighbours light grey, state border line when present. No labels, seat dot or scale. Missing `/profile` or map → today's text-only image. It never throws because of the map.
- **i18n:** any new visible text goes to both `messages/pt-BR.json` and `messages/en.json`, and `npm run i18n:check` stays green.

## Review Focus

1. **Frontend deployed before the backend** (`/directory` → 404 or 500): the sitemap lists every profile with `'2026-10-14'`, and nothing throws. Pinned in Task 3.
2. **Ties and gaps in the rank:** the 26 SP municipalities with N4 = 0 share one position, MG rows (N4 null) get `rank: null`, and the directory's rank equals `/context`'s for the same place. Pinned in Task 1 (unit and DB).
3. **Fresh database** without `staging.ingest_runs` or `municipality_cp2b_potential`: the endpoint answers 200 with `last_updated: null`, and the sitemap falls back. Pinned in Tasks 1 and 3.
4. **A crawler hitting a stale or forged `?v=`:** it gets the current image with the 5-minute header, never the one-year one. Pinned in Task 4.
5. **Share image for an MG place or with `/profile` down:** the text-only image (MG says "sem dado CP2b"), with status 200. Pinned in Task 5.

---

### Task 0: Worktree, docs and Docker

**Files:**
- Create: `docs/superpowers/specs/2026-11-29-perfil-municipal-pr5a-design.md` (copied from the scratchpad)
- Create: `docs/superpowers/plans/2026-11-29-perfil-municipal-pr5a-directory.md` (this plan)
- Create (scratchpad, not in the repo): `compose.profile-directory.yml`

- [ ] **Step 1:** `git -C A:/Pilar-2b-limpo fetch origin`, then `git -C A:/Pilar-2b-limpo worktree add A:/Pilar-2b-profile-directory -b feat/profile-directory origin/main`. Expected: the new worktree's HEAD is #67's squash commit.
- [ ] **Step 2:** Copy the design and this plan into `docs/superpowers/` of the new worktree.
- [ ] **Step 3:** Write the compose override. Run it from `A:\Pilar-2b-limpo\cp2b-workspace\NewLook`, as for PR 4. It mounts **both** services from the new worktree:
  - backend: `A:/Pilar-2b-profile-directory/cp2b-workspace/NewLook/backend:/app` and `…/data/canonical_parameters:/app/data/canonical_parameters`;
  - frontend: `…/frontend:/app`, with anonymous `/app/node_modules` and `/app/.next`.

  Recreate both containers with `--renew-anon-volumes` on the frontend.

  Expected: `curl -s localhost:<backend port>/api/v1/municipalities/3521705/profile` answers 200, and `localhost:3006/pt-BR/municipalities/itabera-sp` answers 200 (warm it once).
- [ ] **Step 4:** Create the ledger with `sdd-workspace` and record the pre-flight.
- [ ] **Step 5: Commit (Lucas):** `docs(profile): design and plan for the directory and share image`.

### Task 1: Backend directory service and endpoint

**Files:**
- Create: `backend/app/services/municipality_directory.py`
- Modify: `backend/app/api/v1/endpoints/municipalities.py`. Add the route next to `/names` (line ~1080), so it is declared before `/{municipality_id}`.
- Test: `backend/tests/unit/services/test_municipality_directory.py`, `backend/tests/unit/endpoints/test_municipality_directory.py`, `backend/tests/integration/test_municipality_directory_db.py`

**Interfaces:**
- Produces:
  - `PROFILE_SOURCES: tuple[str, ...]`;
  - `parse_ufs(raw: str | None) -> list[str] | None`, which raises `ValueError` for any token outside the 27 UF siglas, and with `None`/empty returns `None` (all states);
  - `shape_directory(rows: list[dict], ingest_date: date | None) -> dict`, which returns `{"data": [...], "updated_through": str | None}`;
  - `build_directory(conn, ufs: list[str] | None, cp2b_view: str) -> dict`.
- Endpoint: `GET /api/v1/municipalities/directory?uf=SP,MG` → the same dict. `ValueError` → 422. DB errors → 500. Cached through `cached_json_response(request, f"municipality-directory:{','.join(ufs) or 'all'}", build, ttl=3600)`.
- `rows` handed to `shape_directory`: `ibge_code` (str), `municipality_name`, `uf`, `immediate_region_code`, `immediate_region`, `population`, `n4` (float | None), `rank_position` (int | None), `rank_of` (int | None) and `potential_loaded_at` (datetime | None).

- [ ] **Step 1: Write the failing unit tests** in `tests/unit/services/test_municipality_directory.py`:

```python
def test_parse_ufs():
    assert parse_ufs(None) is None and parse_ufs("") is None
    assert parse_ufs("sp, MG") == ["SP", "MG"]
    with pytest.raises(ValueError):
        parse_ufs("SP,XX")

def test_shape_keeps_null_and_zero_n4_and_rank():
    rows = [row("3521705", n4=10.6e6, pos=164, of=645), row("3552007", n4=0.0, pos=620, of=645),
            row("3170206", uf="MG", n4=None, pos=None, of=None)]
    out = shape_directory(rows, ingest_date=date(2026, 11, 28))["data"]
    assert out[0]["rank"] == {"position": 164, "of": 645}
    assert out[1]["n4"] == 0.0 and out[1]["rank"] == {"position": 620, "of": 645}
    assert out[2]["n4"] is None and out[2]["rank"] is None
    assert set(out[0]) == {"ibge_code", "name", "uf", "immediate_region_code", "immediate_region",
                           "population", "n4", "rank", "last_updated"}

def test_last_updated_is_the_latest_of_the_two_dates():
    later = datetime(2026, 12, 2, 23, 30, tzinfo=timezone.utc)
    out = shape_directory([row("3521705", loaded=later), row("3170206", uf="MG", loaded=None)],
                          ingest_date=date(2026, 11, 28))
    assert [r["last_updated"] for r in out["data"]] == ["2026-12-02", "2026-11-28"]
    assert out["updated_through"] == "2026-12-02"

def test_last_updated_null_without_dates():
    out = shape_directory([row("3170206", uf="MG", loaded=None)], ingest_date=None)
    assert out["data"][0]["last_updated"] is None and out["updated_through"] is None
```

(`row(...)` is a local helper that builds the dict from the Interfaces line.)

- [ ] **Step 2: Write the failing endpoint tests** in `tests/unit/endpoints/test_municipality_directory.py`, following `test_municipality_profile.py` (fake `get_db`, `clear_cache`, monkeypatch `municipalities.build_directory`):
  - `test_directory_passes_ufs`: `?uf=SP,MG` reaches `build_directory` as `["SP", "MG"]`, and the body is returned as is.
  - `test_directory_rejects_bad_uf`: `?uf=XX` → 422.
  - `test_directory_route_is_not_shadowed`: `GET /api/v1/municipalities/directory` doesn't hit `/{municipality_id}`; asserted by `build_directory` being called.
  - `test_directory_db_error_is_500`: `build_directory` raises `RuntimeError` → 500.
- [ ] **Step 3: Run both.** `docker exec cp2b-backend-dev python -m pytest -q tests/unit/services/test_municipality_directory.py tests/unit/endpoints/test_municipality_directory.py`. Expected: FAIL (`ImportError` / 404).
- [ ] **Step 4: Implement.**
  - **SQL:** one query: `municipalities m LEFT JOIN {cp2b_view} v ON v.ibge_code = m.ibge_code::int`, `LEFT JOIN (SELECT ibge_code, max(loaded_at) … GROUP BY 1) p` on the same code. Only join `p` when `_table_exists(cursor, 'municipality_cp2b_potential')`; otherwise `NULL::timestamptz`.
  - **Rank:** `CASE WHEN n4 IS NOT NULL THEN rank() OVER (PARTITION BY m.ibge_code::int / 100000, (n4 IS NULL) ORDER BY n4 DESC) END`, with the matching `count(*)` for `rank_of`. Filter `m.uf = ANY(%s)` when `ufs` is set. `ORDER BY m.municipality_name`.
  - **Ingest date:** a second query, `SELECT max(created_at) FROM staging.ingest_runs WHERE source_id = ANY(%s) AND promoted_at IS NOT NULL`, only when `_table_exists(cursor, 'ingest_runs', schema='staging')`.
  - Move `_table_exists` (now in the endpoints module) to a place both can import, or pass it in. Don't duplicate it.
- [ ] **Step 5: Run the unit tests.** Expected: PASS.
- [ ] **Step 6: Write the DB test** in `tests/integration/test_municipality_directory_db.py` (`pytestmark = pytest.mark.database`, `db_connection` fixture):
  - `test_rank_matches_context`: for `3521705` (Itaberá) and `3552007` (Silveiras, N4 0), the directory's `rank` equals `(position, of_total)` from `cursor.execute(_RANK_SQL, (code // 100000, code))`.
  - `test_zero_n4_ties_share_a_position`: all SP rows with `n4 == 0` have one `rank.position`.
  - `test_mg_has_no_rank`: every MG row has `rank is None` while the MG N4 is not loaded. Skip, with a reason, if any MG N4 is non-null.
  - `test_sp_count`: `?uf=SP` returns 645 rows.

  Run: `docker exec cp2b-backend-dev sh -c 'TEST_DATABASE_URL=$DATABASE_URL python -m pytest -q -m database tests/integration/test_municipality_directory_db.py'`. Expected: PASS. Confirm the PAM/PPM ids in `PROFILE_SOURCES` against the same DB.
- [ ] **Step 7:** `curl -s 'localhost:<backend port>/api/v1/municipalities/directory?uf=SP' | python -c "import json,sys; d=json.load(sys.stdin); print(len(d['data']), d['updated_through'], d['data'][0])"`. Expected: `645`, a date, and an Abadia-or-A-row with all nine keys. Payload for `uf=SP,MG`: under ~250 KB.
- [ ] **Step 8:** Full backend unit suite: `docker exec cp2b-backend-dev python -m pytest -q tests/unit`. Expected: no new failures against `main`. Record the baseline count first.
- [ ] **Step 9: Commit (Lucas):** `feat(api): municipality directory with state rank and update date`.

### Task 2: Frontend `municipalityIndex`

**Files:**
- Create: `frontend/src/lib/municipalityIndex.ts`
- Test: `frontend/src/lib/__tests__/municipalityIndex.test.ts`

**Interfaces:**
- Consumes: `GET /municipalities/directory?uf=SP,MG` from Task 1.
- Produces:
  - `interface IndexEntry { ibge: string; name: string; uf: string; slug: string; regionCode: string | null; regionName: string | null; population: number | null; n4: number | null; rank: { position: number; of: number } | null; lastUpdated: string | null }`;
  - `indexFrom(body: unknown): { entries: IndexEntry[]; updatedThrough: string | null } | null`;
  - `municipalityIndex(): Promise<{ entries: IndexEntry[]; updatedThrough: string | null } | null>`;
  - `resetMunicipalityIndex(): void`.

  Same cache rule as `municipalityDirectory`: 1 h, a minute after a failure.

- [ ] **Step 1: Write the failing tests:**
  - `indexFrom` maps every field and builds `slug` with `municipalitySlug(name, ibge)` (Itaberá → `itabera-sp`).
  - It drops rows outside `isPublicMapMunicipality`, and rows without a 7-digit code or a name.
  - It keeps `n4: 0` and `rank` as given, and maps `n4: null` → `null`.
  - It returns `null` for a body without a `data` array.
  - `municipalityIndex` requests `/municipalities/directory?uf=SP,MG` (mock `serverGetJson`).
  - It returns `null` and retries after `RETRY_MS` when the read fails. It caches for an hour.
- [ ] **Step 2: Run.** `docker exec cp2b-frontend-dev npx jest --ci municipalityIndex`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement.** Derive the `uf` list from `mapScope` (SP and MG): add `PUBLIC_MAP_UFS = ['SP', 'MG'] as const` in `mapScope.ts`, next to the codes, and use it here. Don't hard-code the list in this module.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** together with Task 3; the index has no consumer until then.

### Task 3: Sitemap dates

**Files:**
- Modify: `frontend/src/app/sitemap.ts:45-52`
- Test: `frontend/src/app/__tests__/sitemap.test.ts` (new)

**Interfaces:**
- Consumes: `municipalityDirectory()` (unchanged) and `municipalityIndex()` (Task 2).

- [ ] **Step 1: Write the failing tests.** Mock both modules.
  - `uses the directory date for a profile`: Itaberá's index `lastUpdated: '2026-11-28'` → both locale URLs of `/municipalities/itabera-sp` carry `lastModified: '2026-11-28'`.
  - `falls back to 2026-10-14 without a date`: the entry has `lastUpdated: null`.
  - `keeps every profile when the index is unavailable`: index → `null`. All directory slugs are present, each with `'2026-10-14'`, and nothing throws.
  - `ignores index rows the directory does not list`: no extra URLs appear.
- [ ] **Step 2: Run.** `docker exec cp2b-frontend-dev npx jest --ci sitemap`. Expected: FAIL on the date assertions.
- [ ] **Step 3: Implement.** Fetch both in parallel (`Promise.all`), build a `Map<ibge, lastUpdated>`, and use `date ?? '2026-10-14'`. Name the fallback constant, e.g. `PROFILE_FALLBACK_DATE`.
- [ ] **Step 4: Run.** Expected: PASS. Then `curl -s localhost:3006/sitemap.xml | grep -A1 'itabera-sp</loc>' | head -4`. Expected: the date from Task 1, Step 7.
- [ ] **Step 5: Commit (Lucas)**, Tasks 2 and 3 together: `feat(seo): real last-modified dates for profiles in the sitemap`.

### Task 4: Share-image mark and cache header

**Files:**
- Create: `frontend/src/lib/shareImage.ts`
- Modify:
  - `frontend/src/app/[locale]/municipalities/[slug]/page.tsx:178-184` (the `image.url` gets `?v=`);
  - `frontend/src/app/[locale]/municipalities/[slug]/share-image/route.tsx` (reads `v`, sets the header).
- Test: `frontend/src/lib/__tests__/shareImage.test.ts`

**Interfaces:**
- Produces:
  - `shareImageMark(p: { methodVersion: string | null; n4: number | null; name: string }): string`, 8 hex characters;
  - `shareImageCacheControl(requested: string | null, current: string): string`;
  - `IMMUTABLE_YEAR = 'public, max-age=31536000, immutable'` and `SHORT = 'public, max-age=300'`.

- [ ] **Step 1: Write the failing tests:**
  - The mark is 8 lowercase hex characters and is stable for the same input.
  - It changes when only `n4` changes (`10.6e6` → `10.7e6`), when only `methodVersion` changes, and from `n4: null` to `n4: 0`.
  - `shareImageCacheControl(mark, mark) === IMMUTABLE_YEAR`.
  - `shareImageCacheControl('deadbeef', mark) === SHORT` and `shareImageCacheControl(null, mark) === SHORT`.
- [ ] **Step 2: Run.** `npx jest --ci shareImage`. Expected: FAIL.
- [ ] **Step 3: Implement.** FNV-1a 32-bit: offset `0x811c9dc5`, prime `0x01000193`, over the UTF-16 code units, with `Math.imul` and `>>> 0`, then `.toString(16).padStart(8, '0')`.
- [ ] **Step 4: Wire it.**
  - `generateMetadata`: `url: publicUrl(\`/${locale}${path}/share-image?v=${shareImageMark(profile)}\`)`.
  - Route: read `request.nextUrl.searchParams.get('v')`, compute the mark from the profile it loads, and pass `headers: { 'Cache-Control': shareImageCacheControl(v, mark) }` to `ImageResponse`.
  - Reading the query makes the handler per URL. Keep the server-side cost bounded by relying on the existing cached profile reads, not on caching the response. Ledger the choice.
- [ ] **Step 5: Run.** Expected: PASS. Then, against the dev server:
  - `curl -sI "localhost:3006/pt-BR/municipalities/itabera-sp/share-image?v=<mark from the page's og:image>" | grep -i cache-control` → the one-year header;
  - `…?v=deadbeef` → `max-age=300`.
- [ ] **Step 6:** Check the header survives a production server.
  - In the `/tmp/b` build copy: `NODE_ENV=production npm run build && PORT=3999 npx next start &`, then the same two `curl -sI` against `:3999`.
  - Expected: the same headers. If Next rewrites them, fix the handler until they survive, ledger what was needed, and re-run.
- [ ] **Step 7: Commit (Lucas):** `feat(seo): content-marked share image url with a year-long cache`.

### Task 5: Share image draws the map

**Files:**
- Create: `frontend/src/lib/shareImageMap.ts`
- Modify: `frontend/src/app/[locale]/municipalities/[slug]/share-image/route.tsx`
- Test: `frontend/src/lib/__tests__/shareImageMap.test.ts`

**Interfaces:**
- Consumes: `ProfileData['place']['map']` (`ProfileMap`: `viewbox`, `self`, `neighbours`, `states`) from `lib/profileData.ts`, and `loadProfileData(ibge)`.
- Produces: `shareMapShapes(map: ProfileMap | null | undefined): { viewBox: string; paths: { d: string; fill: string; stroke: string; strokeWidth: number }[] } | null`.

- [ ] **Step 1: Write the failing tests** (use the existing `fixtures/profile-3521705.json` through `profileDataFrom`):
  - Itaberá gives `viewBox` equal to the map's.
  - The neighbours are drawn first in grey, and self last with fill `#00573A`.
  - State border paths have fill `none`.
  - The paths' count is `neighbours + states + 1`.
  - `null`/`undefined` map → `null`. A map with `self: null` → `null`. Empty `d` strings are skipped.
- [ ] **Step 2: Run.** `npx jest --ci shareImageMap`. Expected: FAIL.
- [ ] **Step 3: Implement** `shareMapShapes`. Then, in the route:
  - load `loadProfileData(ibge)` alongside the profile, with failures caught to `null`;
  - put the text on the left, and on the right `<svg viewBox width height>` with the paths when `shareMapShapes` returns non-null;
  - keep today's layout when it returns `null`;
  - shrink the name size so long names fit the left half.
- [ ] **Step 4: Run.** Expected: PASS. Open in the browser and screenshot with Playwright:
  - `/pt-BR/municipalities/itabera-sp/share-image`: map at right;
  - `/pt-BR/municipalities/uberlandia-mg/share-image`: "sem dado CP2b", with or without its map, status 200;
  - a long name (`sao-jose-do-rio-preto-sp`): no overflow.
- [ ] **Step 5: Commit (Lucas):** `feat(profile): draw the municipality map on the share image`.

### Task 6: Finish

- [ ] **Step 1:** Run the full frontend suite, typecheck, lint on touched files, and `npm run i18n:check`. Then the full backend unit suite. Expected: all green, counts recorded.
- [ ] **Step 2:** Production build in `/tmp/b`. Expected: success; `/sitemap.xml` and the share-image route are listed.
- [ ] **Step 3:** E2E smoke, as in PR 4: Playwright borrowed from `A:/Pilar-2b-limpo` through `NODE_PATH`, with `PLAYWRIGHT_SKIP_WEBSERVER=1` and `PLAYWRIGHT_BASE_URL=http://localhost:3006`, running `e2e/i18n.public.spec.ts` and `e2e/a11y.public.spec.ts`. Judge only the `[public]` Chromium project, against the PR 4 baseline.
- [ ] **Step 4:** Final whole-branch review by a fresh subagent on the most capable model, with the review package, this plan, the spec and the ledger rulings. Then one fix pass, test-first.
- [ ] **Step 5:** Give Lucas the commit commands per task, the push, the PR body from the template, `/code-review https://github.com/aikiesan/Pilar-2b/pull/<n> --comment`, and the Docker check. Note in the PR that deploy order is backend first, and that the reverse also works by design.
