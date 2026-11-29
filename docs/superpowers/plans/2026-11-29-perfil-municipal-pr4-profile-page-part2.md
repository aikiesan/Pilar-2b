# Municipality profile page, part 2: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The municipality page's second half matches mock v8: energy hook, neighbours, six questions, explore cards, notes and sources. The page also gets the new title and description, a `Dataset` JSON-LD node, and a "Simular uma usina em <Nome>" link that opens the calculator with the place and its main activity already chosen (SP only). All of it in pt-BR and English.

**Architecture:**
- Pure text and data builders in `lib/`, all unit-tested:
  - `profileEnergy.ts`: hook, GWh, transition steps, calculator link;
  - `profileNeighbours.ts`: in-scope bars and headline;
  - `profileQuestions.ts`: the six Q&As;
  - `profileSearch.ts`: title, description, `Dataset`.
- Props-only server components under `components/municipality/profile/` render them.
- `page.tsx` replaces its current `#energia` block with these sections in mock order.
- The calculator reads `?m=&a=` once on mount.

**Tech Stack:** Next.js 16 (App Router, ISR), React 19 server components, next-intl 4, Tailwind with the app tokens, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-perfil-municipal-pr4-design.md`, which builds on `docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md` (sections 3 items 6–10, 4 and 5). Mock: `docs/superpowers/specs/2026-11-28-perfil-municipal-seo/itabera-mock-v8.html`, from `id="energia"` to the end, plus its "Notas do mock".

## Global Constraints

- Worktree `A:\Pilar-2b-profile-part2`, branch `feat/profile-page-part2`, cut from `origin/main` **after #64 is merged**. Paths below are relative to `cp2b-workspace/NewLook/frontend/` unless they start with `docs/`.
- **Absent is never 0.** A null value drops its sentence, tile, question or section. Never "0", "—" in place of a fact, or "N/A".
- **Every sentence comes from a number on the page.** The calculator link carries **no quantity**.
- All copy goes in `messages/pt-BR.json` and `messages/en.json` under `municipality_profile` (calculator copy under `calculator`). `npm run i18n:check` and `npm run i18n:scan` pass, including the strict mode for unused keys. Keys that the new sections make unused are deleted.
- Place and IBGE region names are never translated; residues, crops and herds are.
- Numbers go through the locale formatter.
- Server components only, except the calculator, which is already a client component.
- Electricity: `GWh/year = N4 × ASSUMPTIONS.ch4LhvMjPerM3 × ASSUMPTIONS.elecEfficiency / 3_600_000`, with `ASSUMPTIONS` imported from `@/app/[locale]/calculator/calculatorEngine`. Do not edit the engine. Itaberá: N4 10.6 M Nm³ → ≈ 36.9 GWh.
- `Dataset.license` = `https://creativecommons.org/licenses/by/4.0/`; distribution DOI `https://doi.org/10.25824/REDU/F36WP9`.
- The calculator link and pre-fill are SP only (IBGE prefix `35`).
- Out of PR 4: the ranking card, region and ranking pages, the sitemap, the share image, and the PR 3 minors.
- Commits: English Conventional Commits, at most 72 characters, lowercase after the colon, no AI attribution. Lucas commits; every commit step below is a command for him, followed by `git status`.
- Tests run in Docker: `docker exec cp2b-frontend-dev npm test -- --ci <pattern>`. Never run `next build` inside `/app` (see Task 7).

## Review Focus

1. **Municipality with no N4** (outside the method's coverage). The energy block becomes the short "em cálculo" box. Question 6, the `Dataset` node, the hook and the "Simular" button all disappear, and the neighbours headline drops its position. Pinned in Tasks 1, 3, 4 and 5.
2. **Main sector urban** (São Paulo, Campinas). The hook and the transition steps use the urban wording. The calculator link carries only `m` when no residue with N4 > 0 maps to an activity, and the top activity residue when one does. Pinned in Task 1.
3. **Neighbours from another state without a page** (Itaberá's PR neighbours). They are left out of the bars and the headline count, but named in question 3 with their UF. SP↔MG neighbours stay in the bars, with the UF. Pinned in Tasks 2 and 3.
4. **`/profile` missing.** Questions that need `/profile` data (1–4) drop. Questions 5 and 6 still come from `/metrics`. The description falls back to the existing one, and the page still renders. Pinned in Tasks 3, 4 and 5.
5. **Calculator opened with bad parameters** (`m` from MG, an unknown code, `a=foo`). It opens exactly as today, with no error and nothing selected. Pinned in Task 6.

---

### Task 0: Worktree, design doc and Docker preview

**Files:**
- Create: `docs/superpowers/specs/2026-11-29-perfil-municipal-pr4-design.md` (copied from the scratchpad)
- Create: `docs/superpowers/plans/2026-11-29-perfil-municipal-pr4-profile-page-part2.md` (this file)
- Create (scratchpad, not committed): `compose.profile-part2.yml`

- [ ] **Step 1:** After #64 is merged, Lucas runs in Git Bash: `cd A:/Pilar-2b-limpo && git fetch origin && git worktree add -b feat/profile-page-part2 A:/Pilar-2b-profile-part2 origin/main`. Then `git -C A:/Pilar-2b-profile-part2 log --oneline -1` must show the #64 squash commit.
- [ ] **Step 2:** Copy the design and this plan into the worktree paths above.
- [ ] **Step 3:** Write the override in the session scratchpad, mounting `A:/Pilar-2b-profile-part2/cp2b-workspace/NewLook/frontend:/app` with the anonymous volumes `/app/node_modules` and `/app/.next`, as in the PR 3 override. Bring up the frontend from `A:\Pilar-2b-limpo\cp2b-workspace\NewLook`: `docker compose -p p2b_test -f docker-compose.yml -f <scratchpad>/compose.profile-part2.yml up -d --no-deps --no-build frontend`. Expected: `http://localhost:3006/pt-BR/municipalities/itabera-sp` renders the PR 3 page.
- [ ] **Step 4: Commit**
```bash
cd A:/Pilar-2b-profile-part2
git add docs/superpowers/specs/2026-11-29-perfil-municipal-pr4-design.md docs/superpowers/plans/2026-11-29-perfil-municipal-pr4-profile-page-part2.md
git commit -m "docs(profile): design and plan for the page's second half"
git status
```

### Task 1: Energy builders

**Files:**
- Create: `src/lib/profileEnergy.ts`
- Test: `src/lib/__tests__/profileEnergy.test.ts`
- Modify: `messages/pt-BR.json`, `messages/en.json` (`municipality_profile.energy.*`)

**Interfaces:**
- Consumes: `MunicipalityProfile`, `ProfileSector` (`lib/municipalityProfile.ts`); `Translator`, `TextFormatter` (`lib/profileText.ts`); `ASSUMPTIONS`; `ActivityType` (calculator engine).
- Produces:
  - `mainSector(p: Pick<MunicipalityProfile,'sectors'>): ProfileSector | null`: the largest sector by N4; null when all are null or 0.
  - `electricityGwh(n4: number): number`.
  - `RESIDUE_ACTIVITY: Partial<Record<string, ActivityType>>`, which is exactly `{sugarcane:'sugarcane', soybean:'soy', corn:'corn', coffee:'coffee', citrus:'citrus', cattle:'cattle', swine:'swine', poultry:'poultry'}`.
  - `calculatorHref(p: Pick<MunicipalityProfile,'ibge'|'residues'>): string | null`. Returns null outside SP. Otherwise `/calculator?m=<ibge>`, plus `&a=<activity>` for the residue with the largest N4 > 0 that has an activity.
  - `energyHook(p: MunicipalityProfile, t: Translator, residueName: (key: string) => string, format: TextFormatter): { eyebrow: string; heading: string; body: string } | null`. Null when `n4` is null.
  - `transitionSteps(sector: ProfileSector, t: Translator): { title: string; body: string }[]`, always 3 items.

- [ ] **Step 1: Write the failing tests**
```ts
test('electricityGwh uses the calculator factors', () => {
  expect(electricityGwh(10.6e6)).toBeCloseTo(36.9, 1)
})
test('mainSector picks the largest and is null without data', () => {
  expect(mainSector({ sectors: { agricultural: 10.2e6, livestock: 1.7e5, urban: 2.3e5 } })).toBe('agricultural')
  expect(mainSector({ sectors: { agricultural: null, livestock: 0, urban: null } })).toBeNull()
})
test('calculatorHref carries the top residue with an activity, SP only', () => {
  const r = (key: string, n4: number | null) => ({ key, sector: 'agricultural' as const, n4 })
  expect(calculatorHref({ ibge: '3521705', residues: [r('soybean', 5.6e6), r('corn', 4.6e6)] })).toBe('/calculator?m=3521705&a=soy')
  expect(calculatorHref({ ibge: '3509502', residues: [r('rsu', 9e6), r('sugarcane', 1e6)] })).toBe('/calculator?m=3509502&a=sugarcane')
  expect(calculatorHref({ ibge: '3550308', residues: [r('rsu', 9e7), r('sewage', 1e7), r('corn', 0)] })).toBe('/calculator?m=3550308')
  expect(calculatorHref({ ibge: '3106200', residues: [r('corn', 1e6)] })).toBeNull()
})
test('energyHook: agricultural names the two main residues; urban has its own wording; null without N4', () => {
  // Itaberá fixture profile → heading mentions both soy and corn straw (pt-BR) and its English twin
  // urban-main profile → heading from energy.hook.urban.heading
  // n4: null → null
})
test('transitionSteps gives three steps per sector in both languages', () => { /* for each sector × locale: length 3, non-empty */ })
```
- [ ] **Step 2: Run them and see them fail.** `docker exec cp2b-frontend-dev npm test -- --ci profileEnergy`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/lib/profileEnergy.ts` and the messages.**
  - Message keys:
    - `energy.hook.{agricultural,livestock,urban}.{eyebrow,heading,body}`; the agricultural heading takes `{residues}` (1–2 names, joined with `format.list`);
    - `energy.steps.{agricultural,livestock,urban}.{1,2,3}.{title,body}`;
    - `energy.big_caption`, `energy.rank_label`, `energy.electricity_label`, `energy.electricity_value` (`≈ {value} GWh/ano`), `energy.factors_note` (`{lhv}`, `{eff}`), `energy.mix_label`, `energy.simulate` (`{name}`), `energy.how`, `energy.pending_title` (`{state}`), `energy.pending_body`.
  - The pt-BR agricultural copy, the steps and the notes come from the mock text. Livestock and urban follow the same tone: short sentences, each tied to the residue.
- [ ] **Step 4: Run the tests and see them pass.** Same command. Expected: PASS.
- [ ] **Step 5: Commit**
```bash
git add src/lib/profileEnergy.ts src/lib/__tests__/profileEnergy.test.ts messages/pt-BR.json messages/en.json
git commit -m "feat(profile): write the energy hook, steps and calculator link"
git status
```

### Task 2: Neighbour bars and headline

**Files:**
- Create: `src/lib/profileNeighbours.ts`
- Test: `src/lib/__tests__/profileNeighbours.test.ts`
- Modify: messages (`municipality_profile.neighbours.headline`, `neighbours.headline_plain`)

**Interfaces:**
- Consumes: `MunicipalityProfile`, `Neighbour`; `isPublicMapMunicipality` (`lib/mapScope.ts`).
- Produces:
  - `neighbourBars(p: Pick<MunicipalityProfile,'ibge'|'name'|'n4'|'neighbours'>): { ibge: string; name: string; n4: number; self: boolean }[]`. It keeps only in-scope neighbours with N4 > 0, adds the place itself (when its N4 is not null), and sorts by N4 descending.
  - `neighboursHeadline(p, bars, t: Translator): string`. With the place among at least 2 bars: `"<Nome> é o {position}º entre os {count} da vizinhança"`. Otherwise `neighbours.headline_plain`.

- [ ] **Step 1: Write the failing tests**
```ts
test('out-of-scope neighbours leave the bars; SP↔MG stay', () => {
  // neighbours: Itapeva 3522406 (26.7e6), a PR code 4128500 (n4 null), an MG code 3100104 (1e6)
  // → names in order [Itapeva, Itaberá(self), <MG>]; PR absent
})
test('headline counts the place among the bars', () => {
  // Itaberá 3rd of 7 → pt-BR 'Itaberá é o 3º entre os 7 da vizinhança'; en 'Itaberá ranks 3rd of the 7 in its neighbourhood'
})
test('no N4 for the place → plain headline, no self bar', () => {})
```
- [ ] **Step 2: Run and see them fail.** `npm test -- --ci profileNeighbours`. Expected: FAIL.
- [ ] **Step 3: Implement.** English ordinals: use `Intl.PluralRules(locale, { type: 'ordinal' })` with keys `neighbours.ordinal.{one,two,few,other}`. pt-BR always uses `º`.
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit**: `feat(profile): rank the place among its in-scope neighbours`.

### Task 3: The six questions

**Files:**
- Create: `src/lib/profileQuestions.ts`
- Test: `src/lib/__tests__/profileQuestions.test.ts`
- Modify: messages (`municipality_profile.questions.*`)

**Interfaces:**
- Consumes: `answerParagraph`, `neighbourNames`, `namedCrops` (`lib/profileText.ts`); `ProfileData`; `MunicipalityProfile`; `HerdKey`.
- Produces: `profileQuestions(args: { profile: MunicipalityProfile; data: ProfileData | null; state: string; uf: string; t: Translator; format: TextFormatter; residueName: (k: string) => string; locale: string }): { id: string; q: string; a: string }[]`. The `id`s are `where`, `people`, `borders`, `activity`, `size` and `biogas`, in that order, and each one appears only when all of its numbers are present.

Rules:
- **where:** the answer is `answerParagraph(...)` without the neighbour sentence. Add a `withNeighbours = true` parameter to `answerParagraph`; the questions pass `false`. Needs `data`.
- **people:** `population_2022` plus the rural share when urban and rural are both present. Needs `data.people.population`.
- **borders:** every map neighbour, from `neighbourNames(...)`, including out-of-scope ones with their UF. "todas em <estado>" only when all of them share the place's UF. Needs at least one neighbour.
- **activity:** the top 1–3 named crops: "em toneladas colhidas (IBGE, PAM {year})". With no crops, the largest herd: "{n} cabeças de {herd} (IBGE, PPM {year})". These are two separate templates (`questions.activity.crops`, `questions.activity.herd`). Nothing when neither exists.
- **size:** `areaKm2` plus density when `data.people.density` exists, otherwise area only. Comes from `profile`.
- **biogas:** N4 plus the top 1–2 residues with N4 > 0. Comes from `profile`; dropped when `n4` is null.

- [ ] **Step 1: Write the failing tests**
```ts
test('Itaberá gets all six, in order', () => {
  expect(qs.map((x) => x.id)).toEqual(['where', 'people', 'borders', 'activity', 'size', 'biogas'])
  expect(qs[1].a).toBe('17.983 pessoas no Censo 2022 (IBGE), 31% delas na zona rural.')
})
test('activity falls back to the herd with "cabeças", never "toneladas"', () => {
  // data.production.crops = [] , herds.bovino = 21900 → a matches /cabeças/ and not /tonelada/
})
test('borders names out-of-scope neighbours with UF and drops "todas em"', () => {})
test('without /profile only size and biogas remain', () => { /* data: null */ })
test('without N4 the biogas question is gone', () => {})
test('English answers use the English templates', () => { /* tEn, fEn: people answer '17,983 people in the 2022 Census (IBGE), 31% of them in rural areas.' */ })
```
- [ ] **Step 2: Run and see them fail.** `npm test -- --ci profileQuestions`. The existing `profileText` tests must still pass after the `answerParagraph` parameter is added.
- [ ] **Step 3: Implement** the builder and the messages.
- [ ] **Step 4: Run** `npm test -- --ci "profileQuestions|profileText"`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat(profile): answer the six questions people search for`.

### Task 4: Title, description and Dataset

**Files:**
- Create: `src/lib/profileSearch.ts`
- Test: `src/lib/__tests__/profileSearch.test.ts`
- Modify: messages (`municipality_profile.meta.title`, new `meta.lead`, `meta.lead_no_distance`, `meta.people`, `meta.crops`, `meta.methane`; `dataset.name`, `dataset.creator`)

**Interfaces:**
- Consumes: `ProfileData`, `MunicipalityProfile`, `statePosition`, `namedCrops`, the formatters.
- Produces:
  - `searchTitle(name: string, uf: string, t: Translator): string`. pt-BR: `"{name} ({uf}): onde fica, população e potencial de biogás · PILAR-2b"`.
  - `searchDescription(args: { profile; data: ProfileData | null; uf; t; format }): string | null`. Returns null when `data` is null, and the page then keeps its current `metaDescription`. Clauses, in order: where with the distance to the seat, people, crops, methane. If the result is longer than 160 characters, drop crops first, then people. Absent clauses drop.
  - `datasetNode(args: { profile; url: string; placeId: string; description: string; t; locale }): Record<string, unknown> | null`. Null when `n4` is null.

- [ ] **Step 1: Write the failing tests**
```ts
test('title follows the mock', () => {
  expect(searchTitle('Itaberá', 'SP', t)).toBe('Itaberá (SP): onde fica, população e potencial de biogás · PILAR-2b')
})
test('Itaberá description fits and carries the four clauses', () => {
  // starts 'Itaberá fica no sudoeste de SP, a 30 km de Itapeva.' ; contains '17.983 habitantes (Censo 2022)'; length ≤ 160
})
test('a long description drops crops first, then people', () => { /* long crop names fixture */ })
test('description is null without /profile', () => {})
test('Dataset carries license, DOI, creator, version and spatialCoverage', () => {
  const d = datasetNode({ ... })!
  expect(d['@type']).toBe('Dataset')
  expect(d.license).toBe('https://creativecommons.org/licenses/by/4.0/')
  expect(d.distribution).toMatchObject({ '@type': 'DataDownload', contentUrl: 'https://doi.org/10.25824/REDU/F36WP9' })
  expect(d.spatialCoverage).toEqual({ '@id': 'https://example/x#place' })
  expect(JSON.parse(JSON.stringify(d))).toEqual(d)
})
test('no Dataset without N4; no version key without a method version', () => {})
```
- [ ] **Step 2: Run and see them fail.** `npm test -- --ci profileSearch`.
- [ ] **Step 3: Implement.** `isBasedOn` lists IBGE (Censo 2022, PAM, PPM) and MapBiomas Collection 11 as `CreativeWork` names. `creator` is `{ '@type': 'Organization', name: t('dataset.creator'), url: 'https://cp2b.unicamp.br' }`. Leave out `temporalCoverage`: the API does not serve it (design: "só se a API servir").
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit**: `feat(seo): write the profile title, description and dataset`.

### Task 5: Sections and page wiring

**Files:**
- Create: `src/components/municipality/profile/EnergySection.tsx`, `NeighboursSection.tsx`, `QuestionsSection.tsx`, `ExploreSection.tsx`
- Test: `src/components/municipality/profile/__tests__/EnergySection.test.tsx`, `NeighboursSection.test.tsx`, `QuestionsSection.test.tsx`, `ExploreSection.test.tsx`
- Modify: `src/app/[locale]/municipalities/[slug]/page.tsx` (replace everything inside `<section id="energia">` and add the new sections after it; `generateMetadata`; `structuredData`)
- Modify: messages (`chapters.neighbours`, `chapters.questions`, `explore.*`, `sources_line`; delete keys left unused, e.g. `next.*`)

**Interfaces:**
- Consumes: everything from Tasks 1–4; the existing `StatTile`, `StackedBar`, `BarList`, `LevelBars`, `Card`, `ShareLinks`, the climate `<details>` block and the notes `<details>` block. Move these as they are; restyle only to match the mock.
- Produces: props-only components. Each section takes already-built strings and numbers (as in PR 3), never a translator.

Layout follows the mock:
- **`#energia`**: a dark petrol block with the hook, the big N4 figure, rank and GWh, the mix bar, the factors note, and the two buttons. "Simular" appears only when `calculatorHref` is not null; "Como calculamos" goes to `/method` and is hidden while `!METHOD_PAGES_ENABLED`. Below that: the 4 tiles, "De onde vem o metano", the levels, the folded climate block, and the 3 steps. Without N4, only the pending box.
- The mock's "Trigo e laranja ainda não entram na conta" sentence is **left out**: no served field pairs PAM crops with CP2b residues, and the mock's own example is wrong (citrus is in CP2b). This is the builder's call that the design allows.
- **`#vizinhos`**: headline, bars with profile links, share, how to cite.
- **`#perguntas`**: `<h2>`, then a `<dl>` with each question as `<dt>` and each answer as `<dd>`, all visible (no `<details>`).
- **`#explorar`**: cards for the map, up to 2 residue catalog cards (from `residueLinks`), compare, and the calculator. The calculator card uses `calculatorHref ?? '/calculator'`, with generic text when it is null.
- **`#notas`**, then the sources line: `Dados: Método CP2b, CP2b v{version} · IBGE · MapBiomas`, dropping the version when it is null.
- `ChapterNav` gains `vizinhos` and `perguntas` (the latter only when there is at least one question).
- `generateMetadata` also loads `loadProfileData(ibge)` and uses `searchTitle` and `searchDescription ?? metaDescription(...)`.
- `structuredData['@graph']` gains `datasetNode(...)` when it is not null. Its description is the biogas question's answer.

- [ ] **Step 1: Write the failing component tests**: one test per component for its main render and one for its empty or absent case:
  - Energy with the hook and buttons vs. the pending box;
  - Neighbours with links, where self has no link;
  - Questions rendering `dt`/`dd` pairs;
  - Explore without a ranking card, with the plain calculator link when `calculatorHref` is null.
- [ ] **Step 2: Run and see them fail.** `npm test -- --ci municipality/profile`.
- [ ] **Step 3: Implement the components and rewire `page.tsx`.**
- [ ] **Step 4: Run the full checks.** `docker exec cp2b-frontend-dev sh -c "npm test -- --ci && npm run typecheck && npm run lint && npm run i18n:check && npm run i18n:scan"`. Expected: all pass, and the test count goes up from 1420.
- [ ] **Step 5: Look at the page in Docker** (restart `cp2b-frontend-dev` first): `itabera-sp`, `campinas-sp`, `sao-paulo-sp`, one MG municipality (with no "Simular" button), one SP/PR border municipality, in `/pt-BR` and `/en`, at 390 px and on desktop. Take the 390 px shots with Python Playwright. Check `view-source:` for the JSON-LD `Dataset` and the new `<title>`.
- [ ] **Step 6: Commit**: `feat(profile): rebuild energy, neighbours, questions and explore`.

### Task 6: Calculator pre-fill and the SP list

**Files:**
- Modify: `src/app/[locale]/calculator/calculatorApi.ts` (`fetchSpMunicipalities`)
- Modify: `src/app/[locale]/calculator/components/BiogasCalculator.tsx`, `StepIdentificacao.tsx`
- Test: `src/app/[locale]/calculator/components/StepIdentificacao.test.tsx` (extend), `src/app/[locale]/calculator/components/BiogasCalculator.test.tsx` (create), `src/app/[locale]/calculator/calculatorApi.test.ts` (create)

**Interfaces:**
- Produces:
  - `fetchSpMunicipalities()` requests `?limit=6000` and returns only the rows whose `ibge_code` starts with `35`.
  - `StepIdentificacao` gains the prop `initialIbge?: string | null`. Once the list has loaded, if the code is in the list and `data.municipality_id` is still null, it calls `onChange` with that municipality and sets the search text.
  - `BiogasCalculator` reads `useSearchParams()` once. `m` matching `^35\d{5}$` goes to `initialIbge`. `a` that is a valid `ActivityType` goes through `handleAtividadeChange` with the default quantity (0) and the activity's default months. Anything else is ignored.

- [ ] **Step 1: Write the failing tests**
```ts
// calculatorApi.test.ts
test('asks for the whole list and keeps SP only', async () => {
  // mock fetch → [{ibge_code:'3521705'},{ibge_code:'3106200'},{ibge_code:'3557105'}]
  // expect URL to contain 'limit=6000'; result codes ['3521705','3557105']
})
// StepIdentificacao.test.tsx
test('selects the municipality given by initialIbge once the list loads', async () => {})
test('ignores an initialIbge that is not in the list', async () => {})
// BiogasCalculator.test.tsx (mock next/navigation useSearchParams)
test('?m=3521705&a=soy pre-selects Itaberá and soy, quantity empty', async () => {})
test('?m=3106200&a=foo opens as today', async () => {})
test('no params opens as today', async () => {})
```
- [ ] **Step 2: Run and see them fail.** `npm test -- --ci calculator`.
- [ ] **Step 3: Implement.** Keep the existing name-typing behaviour unchanged. `useSearchParams` is safe here because the page already loads `BiogasCalculator` with `ssr: false`.
- [ ] **Step 4: Run and see them pass.** Then open `http://localhost:3006/pt-BR/calculator?m=3521705&a=soy` in Docker, and from the Itaberá profile click "Simular uma usina em Itaberá". Itaberá is chosen in step 1, soy is chosen in step 2, and the quantity field is empty.
- [ ] **Step 5: Commit**: `feat(calculator): open with the place and activity from the link`.

### Task 7: Production build, review and PR

- [ ] **Step 1: Production build outside `/app`.** `docker exec cp2b-frontend-dev sh -c "rm -rf /tmp/b && mkdir /tmp/b && cd /app && tar cf - --exclude=node_modules --exclude=.next . | tar xf - -C /tmp/b && cp -a /app/node_modules /tmp/b/ && cd /tmp/b && NODE_ENV=production npm run build"`. Expected: the build succeeds and the municipality route is listed.
- [ ] **Step 2: E2E smoke against Docker.** `npx playwright test e2e/i18n.public.spec.ts e2e/a11y.public.spec.ts`. Expected: pass.
- [ ] **Step 3:** Lucas pushes and opens the PR with the repo template (in English), adding before/after screenshots at 390 px. Then run `/code-review https://github.com/aikiesan/Pilar-2b/pull/<n> --comment` with the **full URL**.
- [ ] **Step 4:** Fix or answer the review findings, have Lucas check the page in Docker one more time, then he merges with "Squash and merge".
