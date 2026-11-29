/**
 * The sentences the municipality profile writes from its numbers: where the
 * place is, who lives there, what the land became, what it produces.
 *
 * Every clause comes from a served figure, and a missing figure drops its
 * clause rather than writing "0" or "N/A". pt-BR and English are separate
 * message templates with fields (spec section 5), never a translation of each
 * other. Nothing here compares with a figure the API does not serve (no "above
 * the state average" without the state's number).
 */
import type { HistoryPoint, ProfileData, ProfileInset, ProfileLand, ProfileMap, PyramidRow } from '@/lib/profileData'

/** The subset of next-intl's translator these builders use. */
export interface Translator {
  (key: string, values?: Record<string, string | number>): string
  has(key: string): boolean
}
/** The subset of next-intl's formatter these builders use. */
export interface TextFormatter {
  number(value: number, options?: Intl.NumberFormatOptions): string
  list(items: Iterable<string>, options?: Intl.ListFormatOptions): string
}

export type Compass =
  | 'north' | 'northeast' | 'east' | 'southeast' | 'south' | 'southwest' | 'west' | 'northwest' | 'center'

/** PAM crops with a name in the catalogs (`crops.<key>`); the API serves them as `pam_<key>`. */
export const PAM_CROP_KEYS = [
  'abacate', 'abacaxi', 'alho', 'algodao_herbaceo_em_caroco', 'amendoim_em_casca', 'arroz_em_casca',
  'aveia_em_grao', 'azeitona', 'banana_cacho', 'batata_doce', 'batata_inglesa', 'borracha_latex_coagulado',
  'cacau_em_amendoa', 'cafe_em_grao_arabica', 'cafe_em_grao_canephora', 'cafe_em_grao_total', 'cana_de_acucar',
  'caqui', 'cebola', 'cevada_em_grao', 'cha_da_india_folha_verde', 'coco_da_baia', 'ervilha_em_grao',
  'feijao_em_grao', 'figo', 'fumo_em_folha', 'girassol_em_grao', 'goiaba', 'laranja', 'limao', 'maca', 'mamao',
  'mandioca', 'manga', 'maracuja', 'marmelo', 'melancia', 'milho_em_grao', 'noz_fruto_seco', 'palmito', 'pera',
  'pessego', 'pimenta_do_reino', 'sorgo_em_grao', 'soja_em_grao', 'tangerina', 'tomate', 'trigo_em_grao',
  'triticale_em_grao', 'urucum_semente', 'uva',
] as const

/**
 * The 27 state capitals (IBGE). The API serves `capital: null` for the capital
 * itself, but also when the capital cannot be read: only a listed code is
 * called "the capital".
 */
const CAPITAL_CODES = new Set([
  '1200401', '2704302', '1600303', '1302603', '2927408', '2304400', '5300108', '3205309', '5208707',
  '2111300', '5103403', '5002704', '3106200', '1501402', '2507507', '4106902', '2611606', '2211001',
  '3304557', '2408102', '4314902', '1100205', '1400100', '4205407', '3550308', '2800308', '1721000',
])

/** Neighbours named in the answer before "and N more". */
const LISTED_NEIGHBOURS = 6
/** Distance from the state's middle under which a place is "in the center". */
const CENTER_RADIUS = 0.15
/** A crop group "passes pasture" only if it holds at least this share of the land. */
const CROSSING_MIN_SHARE = 0.1
/** "Almost all in town" under this rural share. */
const MOSTLY_URBAN = 0.05
/** The population is "stable" while it stays within 2% of its peak. */
const STABLE_FROM_PEAK = 0.98

const percent = (format: TextFormatter, share: number) =>
  format.number(share, { style: 'percent', maximumFractionDigits: 0 })
const whole = (format: TextFormatter, value: number) => format.number(Math.round(value))
const lower = (s: string) => s.toLowerCase()
const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// ---------- place ----------

/** Bounds of the coordinates in an SVG path of absolute M/L commands (the API's ST_AsSVG output). */
export function pathBounds(d: string): { minX: number; maxX: number; minY: number; maxY: number } | null {
  const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
  if (nums.length < 2) return null
  const xs = nums.filter((_, i) => i % 2 === 0)
  const ys = nums.filter((_, i) => i % 2 === 1)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

/**
 * Where the municipality sits in its state: the compass point from the middle
 * of the state's outline to the municipality's point, in the inset's frame.
 */
export function statePosition(inset: ProfileInset | null): Compass | null {
  if (!inset?.state || !inset.selfPoint) return null
  const b = pathBounds(inset.state)
  if (!b || b.maxX === b.minX || b.maxY === b.minY) return null
  const dx = (inset.selfPoint[0] - b.minX) / (b.maxX - b.minX) - 0.5
  const dy = (inset.selfPoint[1] - b.minY) / (b.maxY - b.minY) - 0.5
  if (Math.hypot(dx, dy) < CENTER_RADIUS) return 'center'
  // SVG y grows downward, so a positive angle turns from east towards south.
  const sectors: Compass[] = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast']
  const index = Math.round((Math.atan2(dy, dx) * 180) / Math.PI / 45)
  return sectors[((index % 8) + 8) % 8]
}

/** The neighbours' names in alphabetical order, with the UF for those in another state. */
export function neighbourNames(map: ProfileMap | null, selfUf: string, locale: string): string[] {
  if (!map) return []
  return map.neighbours
    .map((n) => (n.uf && n.uf !== selfUf ? `${n.name} (${n.uf})` : n.name))
    .sort((a, b) => a.localeCompare(b, locale))
}

/** Accent- and case-folded, for comparing a city with IBGE's spelling of a region. */
function folded(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/**
 * Whether a city is the seat a region is named after. IBGE names some regions
 * after several cities ("Caraguatatuba - Ubatuba - São Sebastião") and spells
 * some differently ("Juíz de Fora"): any of the named cities counts.
 */
function isSeatOf(city: string, region: string): boolean {
  const name = folded(city)
  return region.split(' - ').some((part) => folded(part) === name)
}

/**
 * The paragraph under the heading: where the municipality is, how far from its
 * reference city and from the capital, and what it borders (left out with
 * `withNeighbours = false`, for the "where" question).
 */
export function answerParagraph(
  p: ProfileData,
  state: string,
  t: Translator,
  format: TextFormatter,
  locale = 'pt-BR',
  withNeighbours = true,
): string | null {
  const compass = statePosition(p.place.inset)
  const compassWord = compass ? t(`compass.${compass}`) : null
  const capital = p.place.capital?.km != null ? p.place.capital : null
  const city =
    p.place.nearestCity?.km != null && p.place.nearestCity.ibge !== p.place.capital?.ibge ? p.place.nearestCity : null

  let first: string
  if (p.place.capital === null && CAPITAL_CODES.has(p.ibge)) {
    first = t('where.capital', {
      name: p.name,
      state,
      position: compassWord ? t('where.capital_position', { compass: compassWord }) : '',
    })
  } else {
    const position = compassWord ? t('where.position', { compass: compassWord, state }) : t('where.in_state', { state })
    const immediate = p.regions.immediate
    const region =
      immediate && !isSeatOf(p.name, immediate) && !(city && isSeatOf(city.name, immediate))
        ? t('where.region', { region: immediate })
        : ''
    const distances =
      city && capital
        ? t('where.distances_city', { km: whole(format, city.km!), city: city.name, capKm: whole(format, capital.km!) })
        : city
          ? t('where.distances_city_only', { km: whole(format, city.km!), city: city.name })
          : capital
            ? t('where.distances_capital', { capKm: whole(format, capital.km!) })
            : null
    first = distances
      ? t('where.sentence', { name: p.name, position, region, distances })
      : t('where.sentence_no_distance', { name: p.name, position, region })
  }

  if (!withNeighbours) return first
  const names = neighbourNames(p.place.map, p.uf, locale)
  const borders =
    names.length === 0
      ? null
      : names.length > LISTED_NEIGHBOURS
        ? t('where.borders_more', {
            list: names.slice(0, LISTED_NEIGHBOURS).join(', '),
            more: names.length - LISTED_NEIGHBOURS,
          })
        : t('where.borders', { list: format.list(names) })
  return [first, borders].filter(Boolean).join(' ')
}

/**
 * The place sentence when /profile is not served: the state, the immediate
 * region and the straight-line distance to its seat, all from /metrics.
 */
export function fallbackAnswer(
  name: string,
  state: string,
  region: string | null,
  seat: { name: string; km: number } | null,
  t: Translator,
  format: TextFormatter,
): string {
  const position = t('where.in_state', { state })
  const regionClause =
    region && !isSeatOf(name, region) && !(seat && isSeatOf(seat.name, region)) ? t('where.region', { region }) : ''
  return seat
    ? t('where.sentence', {
        name,
        position,
        region: regionClause,
        distances: t('where.distances_city_only', { km: whole(format, seat.km), city: seat.name }),
      })
    : t('where.sentence_no_distance', { name, position, region: regionClause })
}

// ---------- people ----------

export function historyTrend(
  history: HistoryPoint[],
): { kind: 'grew' | 'peaked' | 'declined' | 'stable'; peakYear: number; firstYear: number } | null {
  if (history.length < 2) return null
  const points = [...history].sort((a, b) => a.year - b.year)
  const last = points[points.length - 1]
  const peak = points.reduce((best, x) => (x.pop > best.pop ? x : best), points[0])
  const firstYear = points[0].year
  if (last.pop >= peak.pop) return { kind: 'grew', peakYear: last.year, firstYear }
  if (last.pop >= STABLE_FROM_PEAK * peak.pop) return { kind: 'stable', peakYear: peak.year, firstYear }
  // A peak at the first census shows no growth on the page: it is a decline since then.
  return { kind: peak.year === firstYear ? 'declined' : 'peaked', peakYear: peak.year, firstYear }
}

/** Share of the census population aged 60 or more (0..1), from the age bands. */
export function shareOver60(pyramid: PyramidRow[]): number | null {
  const total = pyramid.reduce((s, r) => s + r.m + r.f, 0)
  if (total <= 0) return null
  const older = pyramid.filter((r) => parseInt(r.age, 10) >= 60).reduce((s, r) => s + r.m + r.f, 0)
  return older / total
}

function ruralShare(p: ProfileData): number | null {
  const urban = p.people?.urban
  const rural = p.people?.rural
  return urban != null && rural != null && urban + rural > 0 ? rural / (urban + rural) : null
}

export function peopleHeadline(p: ProfileData, t: Translator, format: TextFormatter): string | null {
  const population = p.people?.population
  if (population == null) return null
  const values = { population: format.number(population) }
  const rural = ruralShare(p)
  if (rural === null) return t('people.headline', values)
  if (rural < MOSTLY_URBAN) return t('people.headline_urban', values)
  return t('people.headline_rural', { ...values, share: percent(format, rural) })
}

export function peopleLede(p: ProfileData, t: Translator, format: TextFormatter): string | null {
  if (!p.people) return null
  const parts: string[] = []
  const trend = historyTrend(p.people.history)
  if (trend) {
    if (trend.kind === 'grew') parts.push(t('people.trend_grew', { name: p.name, first: trend.firstYear }))
    else if (trend.kind === 'peaked') parts.push(t('people.trend_peaked', { name: p.name, peak: trend.peakYear }))
    else if (trend.kind === 'declined') parts.push(t('people.trend_declined', { name: p.name, first: trend.firstYear }))
    else parts.push(t('people.trend_stable', { name: p.name, peak: trend.peakYear }))
    if (trend.firstYear > 1970) parts.push(t('people.data_from', { first: trend.firstYear }))
  }
  const rural = ruralShare(p)
  const older = shareOver60(p.people.pyramid)
  if (rural !== null && older !== null) {
    parts.push(t('people.rural_age', { rural: percent(format, rural), age: percent(format, older) }))
  } else if (rural !== null) {
    parts.push(t('people.rural_only', { rural: percent(format, rural) }))
  } else if (older !== null) {
    parts.push(t('people.age_only', { age: percent(format, older) }))
  }
  return parts.length ? parts.join(' ') : null
}

// ---------- land ----------

const CROP_GROUPS = ['soy', 'cane', 'crops'] as const
type CropGroup = (typeof CROP_GROUPS)[number]
type SeriesKey = keyof ProfileLand['series']

/** Hectares of all groups, per year. */
export function landTotals(land: ProfileLand): number[] {
  return land.years.map((_, i) => Object.values(land.series).reduce((s, v) => s + (v?.[i] ?? 0), 0))
}

/** The leading crop group, when it holds enough of the land to matter in the last year. */
export function leadingCrop(land: ProfileLand): CropGroup | null {
  const last = land.years.length - 1
  const total = landTotals(land)[last]
  const best = CROP_GROUPS.filter((g) => land.series[g]).sort(
    (a, b) => land.series[b]![last] - land.series[a]![last],
  )[0]
  return best && total > 0 && land.series[best]![last] / total >= CROSSING_MIN_SHARE ? best : null
}

/**
 * The year the leading crop group passed pasture for good: it started below,
 * is still ahead in the last year, and this is where its last run above began.
 */
export function landCrossing(land: ProfileLand | null): { group: CropGroup; year: number } | null {
  if (!land?.series.pasture) return null
  const group = leadingCrop(land)
  if (!group) return null
  const crop = land.series[group]!
  const pasture = land.series.pasture
  const last = crop.length - 1
  if (crop[0] >= pasture[0] || crop[last] <= pasture[last]) return null
  let start = last
  while (start > 0 && crop[start - 1] > pasture[start - 1]) start--
  return { group, year: land.years[start] }
}

function largestGroup(land: ProfileLand, index: number): SeriesKey | null {
  const entries = (Object.entries(land.series) as [SeriesKey, number[]][]).filter(([, v]) => v[index] > 0)
  if (!entries.length) return null
  return entries.sort((a, b) => b[1][index] - a[1][index])[0][0]
}

export function landHeadline(p: ProfileData, t: Translator, format: TextFormatter): string | null {
  if (!p.land) return null
  const crossing = landCrossing(p.land)
  if (crossing) return t('land.headline_crossing', { year: crossing.year, crop: t(`land.in_text.${crossing.group}`) })
  const last = p.land.years.length - 1
  const group = largestGroup(p.land, last)
  const total = landTotals(p.land)[last]
  if (!group || total <= 0) return null
  return t('land.headline_largest', {
    group: t(`land_groups.${group}`),
    share: percent(format, p.land.series[group]![last] / total),
    name: p.name,
  })
}

export function landLede(p: ProfileData, t: Translator, format: TextFormatter): string | null {
  if (!p.land) return null
  const land = p.land
  const last = land.years.length - 1
  const total = landTotals(land)
  if (total[0] <= 0 || total[last] <= 0) return null
  const share = (g: SeriesKey, i: number) => percent(format, land.series[g]![i] / total[i])
  const crossing = landCrossing(land)
  if (crossing) {
    return t('land.lede_crossing', {
      first: land.years[0],
      last: land.years[last],
      name: p.name,
      pastureFirst: share('pasture', 0),
      pastureLast: share('pasture', last),
      crop: t(`land.in_text.${crossing.group}`),
      cropLast: share(crossing.group, last),
    })
  }
  const group = largestGroup(land, last)
  if (!group) return null
  return t('land.lede_largest', {
    first: land.years[0],
    last: land.years[last],
    name: p.name,
    group: lower(t(`land_groups.${group}`)),
    shareFirst: share(group, 0),
    shareLast: share(group, last),
  })
}

// ---------- production ----------

/** A PAM crop's name (`pam_soja_em_grao` → "Soja"), or null when the catalogs have none. */
export function cropName(key: string, t: Translator): string | null {
  const crop = key.replace(/^pam_/, '')
  return t.has(`crops.${crop}`) ? t(`crops.${crop}`) : null
}

/** The served crops that have a name in the catalogs, largest first, with that name. */
export function namedCrops(p: ProfileData, t: Translator): { key: string; t: number; label: string }[] {
  return (p.production?.crops ?? []).flatMap((c) => {
    const label = cropName(c.key, t)
    return label ? [{ ...c, label }] : []
  })
}

export function productionHeadline(p: ProfileData, t: Translator, format: TextFormatter): string | null {
  const crops = namedCrops(p, t).slice(0, 3)
  if (!crops.length) return null
  if (crops.length === 1) return t('production.headline_one', { crop: crops[0].label })
  return t('production.headline', { crops: capitalised(format.list(crops.map((c) => lower(c.label)))) })
}

export function productionLede(p: ProfileData, t: Translator, format: TextFormatter): string | null {
  const crops = namedCrops(p, t)
  const year = p.production?.cropsYear
  if (!crops.length || year == null) return null
  const [a, b] = crops
  if (!b) return t('production.lede_one', { name: p.name, t: whole(format, a.t), crop: lower(a.label), year })
  return t('production.lede', {
    name: p.name,
    t: whole(format, a.t),
    crop: lower(a.label),
    year,
    t2: whole(format, b.t),
    crop2: lower(b.label),
  })
}

// ---------- chapters ----------

export type ProfileChapter = 'pessoas' | 'terra' | 'producao'

/** The chapters the served data can fill, in page order. */
export function profileSections(data: ProfileData | null): ProfileChapter[] {
  if (!data) return []
  const out: ProfileChapter[] = []
  if (data.available.people && data.people) out.push('pessoas')
  if (data.available.land && data.land) out.push('terra')
  const prod = data.production
  if (data.available.production && prod && (prod.crops.length > 0 || prod.herds)) out.push('producao')
  return out
}
