/**
 * The municipality profile (GET /api/v1/municipalities/{ibge}/profile): where
 * the place is, who lives there, what the land became and what it produces,
 * with the location map already drawn by the API (PostGIS, SVG paths).
 *
 * Absent is never 0. A section the API did not serve, or served malformed, is
 * null and the page leaves it out; a malformed row inside a section is dropped.
 * The read waits up to 10 s: a cold profile takes up to ~3 s to draw its map,
 * and the default 3 s would turn every first visit into a page without it.
 */
import { serverGetJson } from '@/lib/serverApi'

export const LAND_GROUPS = [
  'forest', 'pasture', 'cane', 'soy', 'crops', 'silviculture', 'mosaic', 'urban', 'other',
] as const
export type LandGroup = (typeof LAND_GROUPS)[number]

export const HERD_KEYS = ['bovino', 'galinaceos_total', 'suino_total'] as const
export type HerdKey = (typeof HERD_KEYS)[number]

export interface MapShape {
  ibge: string
  name: string
  uf: string
  d: string
  inScope?: boolean
}
export type MapLabelKind = 'self' | 'self_outside' | 'member' | 'neighbour' | 'city' | 'other'
export interface MapLabel {
  text: string
  x: number
  y: number
  kind: MapLabelKind
  anchor?: 'start' | 'end'
}
export type Point = [number, number]
export interface ProfileMap {
  viewbox: string
  self: MapShape | null
  neighbours: MapShape[]
  others: MapShape[]
  states: { uf: string; d: string }[]
  labels: MapLabel[]
  points: { self: Point | null; nearestCity: Point | null }
  scale: { km: number; px: number }
}
export interface ProfileInset {
  viewbox: string
  state: string | null
  region: string | null
  self: string | null
  selfPoint: Point | null
  capitalPoint: Point | null
}
export interface CityRef {
  ibge: string
  name: string
  km: number | null
}
export interface PyramidRow {
  age: string
  m: number
  f: number
}
export interface HistoryPoint {
  year: number
  pop: number
}
export interface ProfilePeople {
  population: number | null
  urban: number | null
  rural: number | null
  pyramid: PyramidRow[]
  history: HistoryPoint[]
  gdpPerCapita: { value: number; year: number | null } | null
  density: number | null
  stateDensity: number | null
}
export interface ProfileLand {
  years: number[]
  series: Partial<Record<LandGroup, number[]>>
}
export interface ProfileProduction {
  crops: { key: string; t: number }[]
  cropsYear: number | null
  herds: (Partial<Record<HerdKey, number>> & { year: number | null }) | null
}
export interface ProfileData {
  ibge: string
  name: string
  uf: string
  regions: { immediate: string | null; intermediate: string | null }
  place: {
    nearestCity: CityRef | null
    capital: CityRef | null
    map: ProfileMap | null
    inset: ProfileInset | null
  }
  people: ProfilePeople | null
  land: ProfileLand | null
  production: ProfileProduction | null
  available: { people: boolean; land: boolean; production: boolean; energy: boolean }
}

type Body = Record<string, unknown>

const obj = (v: unknown): Body | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Body) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
/** A finite number actually served as a number (strings and null are not data here). */
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function point(v: unknown): Point | null {
  const a = arr(v)
  const x = num(a[0])
  const y = num(a[1])
  return a.length === 2 && x !== null && y !== null ? [x, y] : null
}

function city(v: unknown): CityRef | null {
  const o = obj(v)
  const ibge = str(o?.ibge_code)
  const name = str(o?.name)
  return o && ibge && name ? { ibge, name, km: num(o.km) } : null
}

/** One outline from the API (`ibge_code`, `name`, `d`, optional `uf`); also the region map's. */
export function mapShapeFrom(v: unknown, withScope = false): MapShape | null {
  const o = obj(v)
  const ibge = str(o?.ibge_code)
  const name = str(o?.name)
  const d = str(o?.d)
  if (!o || !ibge || !name || !d) return null
  const out: MapShape = { ibge, name, uf: str(o.uf) ?? '', d }
  if (withScope) out.inScope = o.in_scope === true
  return out
}

const LABEL_KINDS: readonly MapLabelKind[] = ['self', 'self_outside', 'member', 'neighbour', 'city', 'other']

/** One map label from the API; also the region map's (kind `member`). */
export function mapLabelFrom(v: unknown): MapLabel | null {
  const o = obj(v)
  const text = str(o?.text)
  const x = num(o?.x)
  const y = num(o?.y)
  const kind = o?.kind as MapLabelKind
  if (!o || !text || x === null || y === null || !LABEL_KINDS.includes(kind)) return null
  const out: MapLabel = { text, x, y, kind }
  if (o.anchor === 'start' || o.anchor === 'end') out.anchor = o.anchor
  return out
}

const present = <T,>(xs: (T | null)[]): T[] => xs.filter((x): x is T => x !== null)

function mapFrom(v: unknown): ProfileMap | null {
  const o = obj(v)
  const viewbox = str(o?.viewbox)
  const scale = obj(o?.scale)
  const km = num(scale?.km)
  const px = num(scale?.px)
  if (!o || !viewbox || km === null || px === null) return null
  const points = obj(o.points)
  return {
    viewbox,
    self: mapShapeFrom(o.self),
    neighbours: present(arr(o.neighbours).map((n) => mapShapeFrom(n, true))),
    others: present(arr(o.others).map((n) => mapShapeFrom(n))),
    states: present(
      arr(o.states).map((s) => {
        const so = obj(s)
        const d = str(so?.d)
        return so && d ? { uf: str(so.uf) ?? '', d } : null
      }),
    ),
    labels: present(arr(o.labels).map(mapLabelFrom)),
    points: { self: point(points?.self), nearestCity: point(points?.nearest_city) },
    scale: { km, px },
  }
}

function insetFrom(v: unknown): ProfileInset | null {
  const o = obj(v)
  const viewbox = str(o?.viewbox)
  if (!o || !viewbox) return null
  return {
    viewbox,
    state: str(o.state),
    region: str(o.region),
    self: str(o.self),
    selfPoint: point(o.self_point),
    capitalPoint: point(o.capital_point),
  }
}

function peopleFrom(v: unknown): ProfilePeople | null {
  const o = obj(v)
  if (!o) return null
  const gdp = obj(o.gdp_per_capita)
  const gdpValue = num(gdp?.value)
  return {
    population: num(o.population_2022),
    urban: num(o.urban),
    rural: num(o.rural),
    pyramid: present(
      arr(o.pyramid).map((r) => {
        const ro = obj(r)
        const age = str(ro?.age)
        const m = num(ro?.m)
        const f = num(ro?.f)
        return ro && age && m !== null && f !== null ? { age, m, f } : null
      }),
    ),
    history: present(
      arr(o.history).map((h) => {
        const ho = obj(h)
        const year = num(ho?.year)
        const pop = num(ho?.pop)
        return ho && year !== null && pop !== null ? { year, pop } : null
      }),
    ),
    gdpPerCapita: gdpValue === null ? null : { value: gdpValue, year: num(gdp?.year) },
    density: num(o.density),
    stateDensity: num(o.state_density),
  }
}

/** Null unless every served series has one finite number per year. */
function landFrom(v: unknown): ProfileLand | null {
  const o = obj(v)
  const years = arr(o?.years).map(num)
  const series = obj(o?.series)
  if (!o || !series || years.length === 0 || years.some((y) => y === null)) return null
  const out: Partial<Record<LandGroup, number[]>> = {}
  for (const group of LAND_GROUPS) {
    if (!(group in series)) continue
    const values = arr(series[group]).map(num)
    if (values.length !== years.length || values.some((x) => x === null)) return null
    out[group] = values as number[]
  }
  return Object.keys(out).length ? { years: years as number[], series: out } : null
}

function productionFrom(v: unknown): ProfileProduction | null {
  const o = obj(v)
  if (!o) return null
  const herdsBody = obj(o.herds)
  let herds: ProfileProduction['herds'] = null
  if (herdsBody) {
    const h: Partial<Record<HerdKey, number>> = {}
    for (const key of HERD_KEYS) {
      const n = num(herdsBody[key])
      if (n !== null) h[key] = n
    }
    herds = Object.keys(h).length ? { ...h, year: num(herdsBody.year) } : null
  }
  return {
    crops: present(
      arr(o.crops).map((c) => {
        const co = obj(c)
        const key = str(co?.key)
        const t = num(co?.t)
        return co && key && t !== null ? { key, t } : null
      }),
    ),
    cropsYear: num(o.crops_year),
    herds,
  }
}

/** Pure: the /profile body → the page's data. Null when the body is not a profile. */
export function profileDataFrom(body: unknown): ProfileData | null {
  const o = obj(body)
  const ibge = str(o?.ibge_code)
  const name = str(o?.name)
  if (!o || !ibge || !/^\d{7}$/.test(ibge) || !name) return null
  const regions = obj(o.regions)
  const place = obj(o.place)
  const available = obj(o.available)
  return {
    ibge,
    name,
    uf: str(o.uf) ?? '',
    regions: {
      immediate: str(obj(regions?.immediate)?.name),
      intermediate: str(obj(regions?.intermediate)?.name),
    },
    place: {
      nearestCity: city(place?.nearest_city),
      capital: city(place?.capital),
      map: mapFrom(place?.map),
      inset: insetFrom(place?.inset),
    },
    people: peopleFrom(o.people),
    land: landFrom(o.land),
    production: productionFrom(o.production),
    available: {
      people: available?.people === true,
      land: available?.land === true,
      production: available?.production === true,
      energy: available?.energy === true,
    },
  }
}

export async function loadProfileData(ibge: string): Promise<ProfileData | null> {
  return profileDataFrom(await serverGetJson<unknown>(`/municipalities/${ibge}/profile`, { timeoutMs: 10000 }))
}
