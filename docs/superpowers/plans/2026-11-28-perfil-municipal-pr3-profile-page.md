# Municipality profile page, part 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The municipality page opens with the approved mock's top half: where the place is (answer paragraph, facts, chips, server-drawn location map), who lives there, what the land became, and what it produces, in pt-BR and English, from `GET /api/v1/municipalities/{ibge}/profile`.

**Architecture:**
- One loader, `lib/profileData.ts`, turns the `/profile` body into typed, nullable data.
- One pure module, `lib/profileText.ts`, writes every data-driven sentence from message templates.
- Props-only server components under `components/municipality/profile/` draw the hero, the three chapters and their SVG charts. No chart library, no client JavaScript.
- `page.tsx` puts them above the existing biogas content. That content stays as it is until PR 4, with its h1 demoted to the h2 of `#energia`.

**Tech Stack:** Next.js 16 (App Router, ISR `revalidate = 3600`), React 19 server components, next-intl 4, Tailwind with the app tokens, Jest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-11-28-perfil-municipal-seo-design.md`, sections 3 (items 1–5), 4 (citable text) and 5 (English). The mock is `docs/superpowers/specs/2026-11-28-perfil-municipal-seo/template3.html`, lines 316–433. The chart geometry is in `build_mock.py` (`lx/ly` for the population line, `axx/axy` for the area chart).

## Global Constraints

- Work in worktree `A:\Pilar-2b-profile-page`, branch `feat/profile-page`, cut from `origin/main` (df2d791). All paths below are relative to `cp2b-workspace/NewLook/frontend/` unless they start with `docs/`.
- **Absent is never 0.** A null field drops its sentence, fact, card or section; nothing shows "0", "—" in place of a fact, or "N/A".
- **Every sentence comes from a number on the page.** No adjectives that a figure does not support ("bem acima da média" is out: the state's rural share is not served).
- **Hard-coded Portuguese is forbidden in `src/`** (`npm run i18n:scan`). All copy lives in `messages/pt-BR.json` and `messages/en.json` under `municipality_profile`, and `npm run i18n:check` passes, including unused-key strict mode.
- Place and IBGE region names are not translated. MapBiomas groups, crops and herds are translated.
- Numbers use the locale formatter (`getFormatter`): 17.983 / 17,983.
- Server components only. `"use client"` is not added anywhere in this PR.
- The hero map comes from the API as SVG paths and is drawn as-is: no simplification or re-projection in the browser.
- `title`, `description`, JSON-LD and the biogas sections below `#energia` are PR 4. They do not change here.
- Visual tokens: Neulis Sans, `ink #1E3E4C`, `terra-600 #00573A`, `lima #B6E03B`.
  - Land colours from the mock: soy `#5CA032`, other crops `#B9DA8F`, pasture `#F1B05F`, mosaic `#E1E7EA`, silviculture `#8DB2C0`, native vegetation `#00573A`, other `#C9D3D8`.
  - Cane and urban have no mock colour: cane `#D9C34A`, urban `#7D8C93`.
- Commits: English Conventional Commits, at most 72 characters, lowercase after the colon, no AI attribution. Lucas commits; every commit step below is a command for him.
- Docker preview: Lucas watches the page at `http://localhost:3006/pt-BR/municipalities/<slug>` while it is built (see Task 0).

## Review Focus

1. **The capital itself, and seats of both regions.** São Paulo has `capital: null` and `nearest_city: null`; Uberlândia has only the capital. The answer paragraph must read naturally, with no "a null km". Pinned in Task 2.
2. **A reference city that is the capital** (São Caetano do Sul → São Paulo). Say the capital distance once, not "a 12 km de São Paulo e 12 km da capital". Pinned in Task 2.
3. **Municipalities created after 1970** (Ilha Comprida: history from 2000). The line starts at the first census present and the lede says where the data begin; no zero points. Pinned in Tasks 2 and 4.
4. **`/profile` missing or slow** (PR 2 not deployed yet, cold cache: up to ~3 s). The page still renders the hero from `/metrics` and the biogas part, without the new chapters, and never throws on a null profile. The loader's timeout is 10 s, not the 3 s default. Pinned in Tasks 1 and 7.
5. **Small crop areas that "cross" pasture** (Ilha Comprida: "other crops" passes pasture in 2018 on a few hectares). Report a crossing only for a crop group that holds at least 10% of the land in the last year. Pinned in Task 2.

---

### Task 0: Docker preview of the worktree

**Files:** none in the repo. Write a scratch override `compose.profile-page.yml`:

```yaml
services:
  frontend:
    volumes:
      - A:/Pilar-2b-profile-page/cp2b-workspace/NewLook/frontend:/app
      - /app/node_modules
      - /app/.next
```

- [ ] **Step 1:** From `A:\Pilar-2b-limpo\cp2b-workspace\NewLook`, run `docker compose -p p2b_test -f docker-compose.yml -f <override> up -d --no-deps --no-build --renew-anon-volumes frontend`. The backend keeps serving `feat/profile-endpoint`, so `/profile` exists.
- [ ] **Step 2:** Run `curl -s -o /dev/null -w "%{http_code}" http://localhost:3006/pt-BR/municipalities/itabera-sp`.
  Expected: `200`.
  If the frontend does not pick up an edit, restart the container. Bind mounts on Windows miss file events.

Revert after the PR merges: the same command without the override.

### Task 1: Profile loader

**Files:**
- Create: `src/lib/profileData.ts`
- Create: `src/lib/__tests__/profileData.test.ts`
- Create: `src/lib/__tests__/fixtures/profile-3521705.json`, the real Itaberá body. Keep the map's `others` to the first 3 entries so the fixture stays small.
- Modify: `src/lib/municipalityProfile.ts`: add `areaKm2: number | null` and `areaYear: number | null`, read from `/metrics` `area_km2` and `area_year`.

**Interfaces:**
- Produces:

```ts
export interface MapShape { ibge: string; name: string; uf: string; d: string; inScope?: boolean }
export interface MapLabel { text: string; x: number; y: number; kind: 'self' | 'self_outside' | 'neighbour' | 'city' | 'other'; anchor?: 'start' | 'end' }
export interface ProfileMap {
  viewbox: string; self: MapShape | null; neighbours: MapShape[]; others: MapShape[]
  states: { uf: string; d: string }[]; labels: MapLabel[]
  points: { self: [number, number] | null; nearestCity: [number, number] | null }
  scale: { km: number; px: number }
}
export interface ProfileInset { viewbox: string; state: string | null; region: string | null; self: string | null; selfPoint: [number, number] | null; capitalPoint: [number, number] | null }
export interface CityRef { ibge: string; name: string; km: number | null }
export interface ProfileData {
  ibge: string; name: string; uf: string
  regions: { immediate: string | null; intermediate: string | null }
  place: { nearestCity: CityRef | null; capital: CityRef | null; map: ProfileMap | null; inset: ProfileInset | null }
  people: {
    population: number | null; urban: number | null; rural: number | null
    pyramid: { age: string; m: number; f: number }[]
    history: { year: number; pop: number }[]
    gdpPerCapita: { value: number; year: number | null } | null
    density: number | null; stateDensity: number | null
  } | null
  land: { years: number[]; series: Partial<Record<LandGroup, number[]>> } | null
  production: { crops: { key: string; t: number }[]; cropsYear: number | null; herds: { bovino?: number; galinaceos_total?: number; suino_total?: number; year: number | null } | null } | null
  available: { people: boolean; land: boolean; production: boolean; energy: boolean }
}
export const LAND_GROUPS = ['forest', 'pasture', 'cane', 'soy', 'crops', 'silviculture', 'mosaic', 'urban', 'other'] as const
export type LandGroup = (typeof LAND_GROUPS)[number]
export function profileDataFrom(body: unknown): ProfileData | null
export async function loadProfileData(ibge: string): Promise<ProfileData | null>   // serverGetJson(`/municipalities/${ibge}/profile`, { timeoutMs: 10000 })
```

- [ ] **Step 1: Write the failing tests.**

```ts
import fixture from './fixtures/profile-3521705.json'
it('reads Itaberá', () => {
  const p = profileDataFrom(fixture)!
  expect(p.place.nearestCity).toEqual({ ibge: '3522406', name: 'Itapeva', km: 24.6 })
  expect(p.place.capital?.km).toBe(246.1)
  expect(p.people?.population).toBe(17983)
  expect(p.people?.history[0]).toEqual({ year: 1970, pop: 14585 })
  expect(p.land?.years).toHaveLength(41)
  expect(p.land?.series.soy?.at(-1)).toBe(57546.6)
  expect(p.production?.crops[0]).toEqual({ key: 'pam_soja_em_grao', t: 163463 })
  expect(p.place.map?.labels.some((l) => l.kind === 'city' && l.anchor === 'start')).toBe(true)
})
it('is null for a body that is not a profile', () => {
  expect(profileDataFrom(null)).toBeNull()
  expect(profileDataFrom({ detail: 'Not found' })).toBeNull()
})
it('keeps absent sections null and drops malformed rows', () => {
  const p = profileDataFrom({ ...fixture, people: null, production: null,
    land: { years: [1985], series: { soy: ['x'] }, unit: 'ha' } })!
  expect(p.people).toBeNull(); expect(p.production).toBeNull(); expect(p.land).toBeNull()
})
it('drops a pyramid row, history point or crop that is not a number', () => {
  const p = profileDataFrom({ ...fixture, people: { ...fixture.people,
    history: [{ year: 1970, pop: null }, { year: 1980, pop: 16399 }] } })!
  expect(p.people?.history).toEqual([{ year: 1980, pop: 16399 }])
})
```

Also add one test that `profileFrom` reads `area_km2: 1100.25, area_year: 2024` into `areaKm2` and `areaYear`, and `null` when they are absent.

- [ ] **Step 2:** Run `npx jest src/lib/__tests__/profileData.test.ts src/lib/__tests__/municipalityProfile.test.ts`.
  Expected: FAIL (module not found, missing fields).
- [ ] **Step 3:** Implement the module.
  - The JSON is snake_case and the types are camelCase.
  - `land` is null unless every listed series has exactly `years.length` finite numbers.
  - A section of a non-null body that fails validation becomes null; the rest stays.
- [ ] **Step 4:** Run the tests again.
  Expected: PASS.
- [ ] **Step 5:** Commit.

```bash
git add cp2b-workspace/NewLook/frontend/src/lib/profileData.ts cp2b-workspace/NewLook/frontend/src/lib/__tests__/profileData.test.ts cp2b-workspace/NewLook/frontend/src/lib/__tests__/fixtures/profile-3521705.json cp2b-workspace/NewLook/frontend/src/lib/municipalityProfile.ts cp2b-workspace/NewLook/frontend/src/lib/__tests__/municipalityProfile.test.ts
git commit -m "feat(profile): read the municipality profile endpoint"
```

### Task 2: Data-driven sentences

**Files:**
- Create: `src/lib/profileText.ts`
- Create: `src/lib/__tests__/profileText.test.ts`
- Modify: `messages/pt-BR.json` and `messages/en.json`, adding `municipality_profile.where`, `.people`, `.land`, `.production`, `.compass`, `.land_groups`, `.crops` and `.herds`.

**Interfaces:**
- Consumes: `ProfileData` and `LandGroup` (Task 1).
- Produces (all pure; `t` is a `createTranslator` / `getTranslations` translator for `municipality_profile`, and `format` is next-intl's formatter):

```ts
export type Compass = 'north' | 'northeast' | 'east' | 'southeast' | 'south' | 'southwest' | 'west' | 'northwest' | 'center'
export function pathBounds(d: string): { minX: number; maxX: number; minY: number; maxY: number } | null
export function statePosition(inset: ProfileInset | null): Compass | null
export function neighbourNames(map: ProfileMap | null, locale: string): string[]   // "Sengés (PR)" for another UF; sorted with localeCompare(locale)
export function answerParagraph(p: ProfileData, state: string, t, format): string | null
export function historyTrend(history: { year: number; pop: number }[]): { kind: 'grew' | 'peaked' | 'stable'; peakYear: number; firstYear: number } | null
export function shareOver60(pyramid: ProfileData['people']['pyramid']): number | null   // 0..1
export function peopleHeadline(p, t, format): string | null
export function peopleLede(p, t, format): string | null
export function landCrossing(land: ProfileData['land']): { group: 'soy' | 'cane' | 'crops'; year: number } | null
export function landHeadline(p, t, format): string | null
export function landLede(p, t, format): string | null
export function productionHeadline(p, t, format): string | null
export function productionLede(p, t, format): string | null
export const PAM_CROP_KEYS: readonly string[]   // the 56 keys below
```

**Rules the tests pin:**

- **`statePosition`.** Take the bounds of `inset.state`. Compute `dx = fx − 0.5` and `dy = fy − 0.5`, where `fx` and `fy` are the self point's fractions of those bounds.
  - If `hypot(dx, dy) < 0.15`, the position is `center`.
  - Otherwise use 8 sectors of 45° by `atan2(dy, dx)`; y grows downward, so `dy > 0` is south.
  - Measured values: Itaberá (0.45, 0.74) → `south`; Uberlândia (0.24, 0.55) → `west`; São Paulo (0.72, 0.70) → `southeast`.
- **`answerParagraph`.** Km values are rounded to whole kilometres. The neighbour clause lists up to 6 names with `format.list` and adds "e mais N" when there are more.
  - Case (a), reference city and capital: `{name} fica no {compass} do estado de {state}, a {km} km de {city} e {capKm} km da capital, em linha reta.`
  - Case (b), when the reference city is not named after the immediate region (it fell back to the intermediate seat): add `, na região de {immediate},` after the compass.
  - Case (c), capital only (no reference city, or the reference city *is* the capital): `…, a {capKm} km da capital, em linha reta.`
  - Case (d), the municipality is the capital (`capital === null`, and its code is the UF's capital): `{name} é a capital do estado de {state}, no {compass} do estado.`
  - When the compass is null, drop the position clause in every case.
- **`historyTrend`.**
  - `grew`: the last census is the maximum.
  - `peaked`: last < 0.98 × peak.
  - `stable`: otherwise.
  - Null when there are fewer than 2 points.
- **`landCrossing`.**
  - Candidate group: whichever of `soy`, `cane`, `crops` is largest in the last year, and only if it holds at least 10% of that year's total.
  - The crossing year is the first year it exceeds `pasture`, and it must have been below pasture in the first year.
  - Otherwise null.
- **Production headline:** the top 3 crop labels in a `format.list`, in lower case except the first letter of the sentence.

- [ ] **Step 1: Write the failing tests** with the real fixture and these exact strings (pt-BR messages, then en via `createTranslator({ locale: 'en', messages: en })`):

```ts
expect(answerParagraph(itabera, 'São Paulo', t, f)).toBe(
  'Itaberá fica no sul do estado de São Paulo, a 25 km de Itapeva e 246 km da capital, em linha reta. ' +
  'Faz limite com Coronel Macedo, Itaí, Itapeva, Itaporanga, Itararé e Riversul.')
expect(answerParagraph(itabera, 'São Paulo', tEn, fEn)).toBe(
  'Itaberá is in the south of São Paulo state, 25 km from Itapeva and 246 km from the state capital, as the crow flies. ' +
  'It borders Coronel Macedo, Itaí, Itapeva, Itaporanga, Itararé, and Riversul.')
// São Paulo (capital: null, nearest_city: null, 23 neighbours)
expect(answerParagraph(saoPaulo, 'São Paulo', t, f)).toMatch(/^São Paulo é a capital do estado de São Paulo, no sudeste do estado\. Faz limite com .+ e mais 17\.$/)
// Uberlândia: capital only
expect(answerParagraph(uberlandia, 'Minas Gerais', t, f)).toMatch(/^Uberlândia fica no oeste do estado de Minas Gerais, a 469 km da capital, em linha reta\./)
// reference city is the capital (São Caetano do Sul)
expect(answerParagraph({ ...itabera, place: { ...itabera.place,
  nearestCity: { ibge: '3550308', name: 'São Paulo', km: 12.1 }, capital: { ibge: '3550308', name: 'São Paulo', km: 12.1 } } }, 'São Paulo', t, f))
  .toContain('a 12 km da capital, em linha reta.')
expect(peopleHeadline(itabera, t, f)).toBe('17.983 pessoas, 31% delas no campo')
expect(peopleLede(itabera, t, f)).toBe('Itaberá cresceu até 2000 e depois perdeu moradores. Hoje 31% da população vive na zona rural e 18% tem 60 anos ou mais.')
expect(peopleLede(ilhaComprida, t, f)).toContain('Os dados começam no censo de 2000.')
expect(landCrossing(itabera.land)).toEqual({ group: 'soy', year: 2006 })
expect(landCrossing(ilhaComprida.land)).toBeNull()   // "other crops" under 10%
expect(landHeadline(itabera, t, f)).toBe('Desde 2006, há mais soja do que pasto')
expect(landLede(itabera, t, f)).toBe('Em 1985 a pastagem cobria 53% de Itaberá. Em 2025 cobre 8%, e a soja ocupa 52%.')
expect(landHeadline(uberlandia, t, f)).toMatch(/^Pastagem cobre \d+% de Uberlândia$/)
expect(productionHeadline(itabera, t, f)).toBe('Soja, milho e trigo lideram a colheita')
expect(productionLede(itabera, t, f)).toBe('Itaberá colheu 163.463 toneladas de soja em 2023, além de 96.400 t de milho.')
expect(pathBounds('M 8 6 L 212 143 100 50 Z')).toEqual({ minX: 8, maxX: 212, minY: 6, maxY: 143 })
```

- The São Paulo, Uberlândia and Ilha Comprida inputs are small literal objects built in the test file from the measured values. The fixture is only Itaberá.
- Add one parity test: every key in `PAM_CROP_KEYS`, `LAND_GROUPS` and the 3 herd keys has a message in both catalogs.
- `PAM_CROP_KEYS`, from the local PAM 2023 load:
  - `abacate abacaxi alho algodao_herbaceo_em_caroco amendoim_em_casca arroz_em_casca aveia_em_grao azeitona banana_cacho batata_doce batata_inglesa borracha_latex_coagulado cacau_em_amendoa cafe_em_grao_arabica cafe_em_grao_canephora cafe_em_grao_total cana_de_acucar caqui cebola cevada_em_grao cha_da_india_folha_verde coco_da_baia ervilha_em_grao feijao_em_grao figo fumo_em_folha girassol_em_grao goiaba laranja limao maca mamao mandioca manga maracuja marmelo melancia milho_em_grao noz_fruto_seco palmito pera pessego pimenta_do_reino sorgo_em_grao soja_em_grao tangerina tomate trigo_em_grao triticale_em_grao urucum_semente uva`
  - Each one is prefixed `pam_` in the API, and its message key is `crops.<key without pam_>`.
  - A crop whose key has no message is left out of the bars (`t.has`), never shown raw.
- [ ] **Step 2:** Run `npx jest src/lib/__tests__/profileText.test.ts`.
  Expected: FAIL.
- [ ] **Step 3:** Implement `profileText.ts` and the messages.
  - Group labels, pt: Vegetação nativa, Pastagem, Cana, Soja, Outras lavouras, Silvicultura, Mosaico de usos, Área urbana, Outros.
  - Group labels, en: Native vegetation, Pasture, Sugarcane, Soy, Other crops, Planted forest, Mixed use, Urban area, Other.
  - Herd labels: Bovinos / Cattle, Galináceos / Poultry, Suínos / Pigs.
  - In-text forms of the three crop groups (soja, cana, lavoura / soy, sugarcane, crops) are their own keys (`land.in_text.*`).
- [ ] **Step 4:** Run the tests again, then `npm run i18n:check`.
  Expected: PASS, with no unused or missing keys. Keys added here are used in Tasks 3–6; until then add them to the same commit as their first use if strict mode objects.
- [ ] **Step 5:** Commit.

```bash
git add cp2b-workspace/NewLook/frontend/src/lib/profileText.ts cp2b-workspace/NewLook/frontend/src/lib/__tests__/profileText.test.ts cp2b-workspace/NewLook/frontend/messages/pt-BR.json cp2b-workspace/NewLook/frontend/messages/en.json
git commit -m "feat(profile): write the place, people, land and crop sentences"
```

### Task 3: Location map and the hero

**Files:**
- Create: `src/components/municipality/profile/LocationMap.tsx`
- Create: `src/components/municipality/profile/PlaceHero.tsx`
- Create: `src/components/municipality/profile/__tests__/LocationMap.test.tsx`
- Create: `src/components/municipality/profile/__tests__/PlaceHero.test.tsx`

**Interfaces:**
- Consumes: `ProfileMap` and `ProfileInset` (Task 1), `answerParagraph` (Task 2), `MunicipalityProfile` (existing, with `areaKm2`).
- Produces:

```tsx
export function LocationMap(props: { map: ProfileMap; inset: ProfileInset | null; uf: string; name: string;
  capital: CityRef | null; immediateRegion: string | null; labels: { title: string; capital: (name: string, km: number) => string; scale: (km: number) => string; inset: (region: string) => string; source: string } })
export function PlaceHero(props: { profile: MunicipalityProfile; data: ProfileData | null; state: string; uf: string; answer: string | null;
  facts: { label: string; value: string; note: string }[]; chips: { label: string; value: string }[];
  mapHref: string; labels: { eyebrow: string; heading: string; openMap: string; compare: string; breadcrumb: ReactNode } })
```

**Drawing.** Port `scripts/render_profile_maps.py` (`_hero`, `_inset`) from the PR 2 branch:
- Layers, in order: `others` (out-of-state ones lighter), neighbours (dashed when out of scope), state borders, self, the capital label at top right, the reference-city dot, the labels, then the scale bar at the bottom right.
- The inset sits at the bottom left at 29% width, captioned with the immediate region.
- Classes become Tailwind `fill-*` and `stroke-*` utilities on the app tokens, so dark mode follows the theme.
- `kind: 'city'` labels honour `anchor: 'end'`.
- The `<svg>` is `role="img"`, with `aria-labelledby` pointing at a `<title>` that reads "Mapa de localização de {name}" / "Location map of {name}".

- [ ] **Step 1: Write the failing tests.**

```tsx
it('draws the shapes, labels, scale and inset from the API', () => {
  render(<LocationMap {...props(fixture)} />)
  const svg = screen.getByRole('img', { name: 'Mapa de localização de Itaberá' })
  expect(svg).toHaveAttribute('viewBox', '0 0 760 560')
  expect(screen.getByText('Itapeva · 25 km')).toBeInTheDocument()
  expect(screen.getByText('20 km')).toBeInTheDocument()
  expect(screen.getByText('São Paulo ↗ 246 km')).toBeInTheDocument()
  expect(screen.getByText('Região imediata de Itapeva')).toBeInTheDocument()
})
it('anchors an end-anchored city label at its end', () => { /* label kind city, anchor end → text-anchor="end" */ })
it('leaves out the capital label for the capital itself', () => { /* capital null → no "↗" text */ })
it('escapes names', () => { /* a name "A<b>" renders as text, no <b> element */ })
```

  PlaceHero tests:
  - Shows h1 "Onde fica Itaberá (SP)", the answer paragraph, the three facts and the three chips.
  - With `data: null`: no map and no answer, but still the h1, the population fact from `/metrics` when served, and the chips.
  - The map comes after the text in the DOM, but on mobile it is first visually (`order-first lg:order-none`).
- [ ] **Step 2:** Run `npx jest src/components/municipality/profile`.
  Expected: FAIL.
- [ ] **Step 3:** Implement both components. Hero layout:
  - Desktop: two columns, `lg:grid-cols-2`.
  - Mobile: map first.
  - Order follows mock lines 316–345.
  - Buttons: `.btn-primary` "Abrir no mapa interativo" (`/map?m={ibge}`) and `.btn-secondary` "Comparar com vizinhos" (`#vizinhos`).
  - The map caption is the mock's source line.
- [ ] **Step 4:** Run the tests again.
  Expected: PASS.
- [ ] **Step 5:** Commit.

```bash
git add cp2b-workspace/NewLook/frontend/src/components/municipality/profile/LocationMap.tsx cp2b-workspace/NewLook/frontend/src/components/municipality/profile/PlaceHero.tsx cp2b-workspace/NewLook/frontend/src/components/municipality/profile/__tests__/LocationMap.test.tsx cp2b-workspace/NewLook/frontend/src/components/municipality/profile/__tests__/PlaceHero.test.tsx cp2b-workspace/NewLook/frontend/messages/pt-BR.json cp2b-workspace/NewLook/frontend/messages/en.json
git commit -m "feat(profile): draw the location map and the place hero"
```

### Task 4: Who lives there

**Files:**
- Create: `src/components/municipality/profile/AgePyramid.tsx`
- Create: `src/components/municipality/profile/PopulationLine.tsx`
- Create: `src/components/municipality/profile/PeopleSection.tsx`
- Create: `src/components/municipality/profile/__tests__/PeopleSection.test.tsx`

**Interfaces:**
- Consumes: `ProfileData['people']` (Task 1), `peopleHeadline` and `peopleLede` (Task 2).
- Produces: `PeopleSection(props: { people: NonNullable<ProfileData['people']>; headline: string | null; lede: string | null; labels: … })`, rendered as `<section id="pessoas">`.

**Charts as SVG.**
- Pyramid: men to the left, women to the right, one row per served band in API order, reversed so 80+ is on top.
- Population line: the x scale spans the first to the last served year (not fixed 1970), with a dot and a value label on each census.
- Both charts carry a visually hidden table (`sr-only`) with the same numbers, so the figures are in the server HTML as text.

**Cards** (mock lines 354–388):
- Pyramid.
- Population line.
- Cidade e campo: a split bar plus counts and %. Shown only when both urban and rural are served.
- Economia: GDP per capita with its year. Shown only when served.

- [ ] **Step 1: Write the failing tests.**
  - Itaberá renders h2 "17.983 pessoas, 31% delas no campo" and the lede.
  - The hidden table holds "80+".
  - With `gdpPerCapita: null` there is no "Economia" card (locally it is null for every municipality).
  - A history of `[{2000, 6704}, {2010, 9025}, {2022, 13419}]` draws 3 points, and the table's first row is 2000.
  - With `urban: null` there is no city/countryside card.
- [ ] **Step 2:** Run the tests.
  Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests again.
  Expected: PASS.
- [ ] **Step 5:** Commit. `git add` the three components, the test and the messages, then:

```bash
git commit -m "feat(profile): show who lives in the municipality"
```

### Task 5: The land

**Files:**
- Create: `src/components/municipality/profile/LandArea.tsx`
- Create: `src/components/municipality/profile/LandSection.tsx`
- Create: `src/components/municipality/profile/__tests__/LandSection.test.tsx`

**Interfaces:**
- Consumes: `ProfileData['land']` and `LAND_GROUPS` (Task 1), `landCrossing`, `landHeadline` and `landLede` (Task 2).
- Produces: `LandSection(…)`, rendered as `<section id="terra">`.

**Chart.**
- A stacked area of all 9 groups, bottom to top: forest, silviculture, pasture, mosaic, soy, cane, crops, urban, other.
- A legend shows only the groups that are above 0 in some year.
- When `landCrossing` is non-null, draw a vertical marker at its year, labelled with the year.

**Duo** (mock lines 399–403): pasture, the leading crop group and native vegetation, first year → last year, in ha. A group that is 0 in both years is dropped.

- [ ] **Step 1: Write the failing tests.**
  - Itaberá: h2 "Desde 2006, há mais soja do que pasto", a marker labelled "2006", and the duo rows Pastagem 58.142 → 8.798 ha and Soja 4.241 → 57.547 ha.
  - Uberlândia-like input: no marker, and h2 matching `/cobre \d+%/`.
  - `land: null`: the parent does not render the section (tested in Task 7).
- [ ] **Step 2:** Run the tests.
  Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests again.
  Expected: PASS.
- [ ] **Step 5:** Commit.

```bash
git commit -m "feat(profile): show forty years of land cover"
```

### Task 6: What it produces

**Files:**
- Create: `src/components/municipality/profile/ProductionSection.tsx`
- Create: `src/components/municipality/profile/__tests__/ProductionSection.test.tsx`

**Interfaces:**
- Consumes: `ProfileData['production']` (Task 1), `productionHeadline` and `productionLede` (Task 2), and `BarList` from `components/municipality/ProfileVisuals.tsx` (existing).
- Produces: `ProductionSection(…)`, rendered as `<section id="producao">`.

The card layout follows mock lines 409–433:
- Crops card: the title "Lavouras, {year}" and the caption "Toneladas colhidas". The harvested area is not served, so the mock's "{area} ha de área colhida" clause is dropped.
- Herds card: "Rebanhos, {year}". Only served herds appear; the card is hidden when `herds` is null.

- [ ] **Step 1: Write the failing tests.**
  - Itaberá: 6 crop bars, first "Soja" with "163.463 t".
  - Herds: Bovinos 20.700, Suínos 5.125, Galináceos 13.000, with year 2024.
  - A crop key with no message (`pam_xyz`) is not shown.
  - `herds: null` hides the herds card; `crops: []` hides the crops card.
- [ ] **Step 2:** Run the tests.
  Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests again.
  Expected: PASS.
- [ ] **Step 5:** Commit.

```bash
git commit -m "feat(profile): show what the municipality produces"
```

### Task 7: Wire the page

**Files:**
- Modify: `src/app/[locale]/municipalities/[slug]/page.tsx`
- Create: `src/components/municipality/profile/ChapterNav.tsx`
- Create: `src/components/municipality/profile/__tests__/ChapterNav.test.tsx`
- Modify: `messages/*.json`. Remove the keys only the old header used (`place.*`, `switch` stays) so strict unused-key mode passes.

**Interfaces:**
- Consumes: everything above, plus `loadProfileData`.
- Produces: the page.
- Fetching: `loadProfileData(ibge)` runs in parallel with `load(slug)`'s calls (`Promise.all`). It is not called in `generateMetadata`, which PR 4 changes.

**Page order:**
1. `PlaceHero` replaces the old `<header>`. The "Não é seu município? Troque" search stays inside the hero, under the chips.
2. `ChapterNav` is sticky under the site header. It lists only the sections present: `#onde-fica`, `#pessoas`, `#terra`, `#producao`, `#energia`.
3. `PeopleSection`, when `data?.available.people && data.people`.
4. `LandSection`, when `data?.available.land && data.land`.
5. `ProductionSection`, when `data?.available.production && data.production`.
6. `<section id="energia">` wraps the existing tiles-to-notes content unchanged.
   - Its first element is an h2 carrying the old h1 text (`t('heading')`), followed by the old summary paragraph.
   - The existing `Card` components and their ids stay as they are.

- [ ] **Step 1: Write the failing tests.**
  - ChapterNav renders links only for the ids it is given, with `aria-label="Nesta página"` / "On this page".
  - Page-level test (`src/app/[locale]/municipalities/[slug]/__tests__/sections.test.tsx`):
    - Extract the section-selection rule as `profileSections(data: ProfileData | null): ('pessoas' | 'terra' | 'producao')[]` in `profileText.ts`.
    - Assert it returns `[]` for `null`, all three for Itaberá, and `['pessoas', 'terra']` for Ilha Comprida (`available.production: false`).
- [ ] **Step 2:** Run the tests.
  Expected: FAIL.
- [ ] **Step 3:** Implement the page wiring.
- [ ] **Step 4:** Run the gates:
  - `npx jest src/lib src/components/municipality`
  - `npm run typecheck`
  - `npm run lint`
  - `npm run i18n:check`

  Expected: all pass.
- [ ] **Step 5: Server HTML check in Docker** (the spec's goal 2: facts written in the server HTML):

```bash
curl -s http://localhost:3006/pt-BR/municipalities/itabera-sp | grep -o 'Itaberá fica no sul do estado de São Paulo[^<]*'
curl -s http://localhost:3006/en/municipalities/itabera-sp | grep -o 'Itaberá is in the south of São Paulo state[^<]*'
curl -s http://localhost:3006/pt-BR/municipalities/sao-paulo-sp | grep -c 'é a capital do estado'
curl -s http://localhost:3006/pt-BR/municipalities/ilha-comprida-sp | grep -c 'id="producao"'
```

  Expected:
  - The two answer sentences are printed in full.
  - `1` for São Paulo.
  - `0` for Ilha Comprida, which has no production section.
- [ ] **Step 6: Visual review.**
  - Screenshot these 6 pages at 1280 px and 390 px wide: Itaberá, São Paulo, Ilha Comprida, Uberlândia, São Caetano do Sul, João Pinheiro.
  - Compare them with `itabera-mock-v8.html`.
  - Lucas looks at the same URLs in Docker before the PR is opened.
- [ ] **Step 7:** Commit.

```bash
git commit -m "feat(profile): open the municipality page with place, people and land"
```

## After the last task

- Run the whole frontend suite (`npm test -- --ci`) and `npm run build` inside the container.
- The PR body uses the repo template:
  - Summary: PR 3 of the profile redesign.
  - Screenshots: the 6 pages.
  - Order note: it must merge after PR 2 (`/profile`). Without PR 2 it degrades to the hero and the biogas part, and is safe either way.
- Add the plan doc in its own commit: `docs(profile): add the profile page implementation plan`.
