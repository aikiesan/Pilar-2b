/**
 * The Monitor's view, kept in the URL so any view can be shared or cited:
 * ?crop=soybean&qty=area&source=pam&year=2024&level=municipality&area=5102504&prelim=1
 *
 * Parsing is lenient (an unknown value falls back to the default) and
 * `resolveState` then fits the view to what the release offers: no residue
 * where the crop has none, no ratio except for area, a year the crop has.
 */
import type { Crop, MapLevel, MapSource, Metric } from '../api/types'
import type { Display } from './mapStyle'

export interface MonitorState {
  crop: string
  /** The quantity drawn. The URL calls it `qty`, because /map already uses `metric` for its own. */
  qty: Metric
  source: MapSource
  /** `null` until resolved: the crop's last non-preliminary year. */
  year: number | null
  level: MapLevel
  area: string | null
  prelim: boolean
  /** Fill the units with their class, or one dot per unit (reference 11). */
  display: Display
}

export const DEFAULT_STATE: MonitorState = {
  crop: 'soybean',
  qty: 'area',
  source: 'pam',
  year: null,
  level: 'municipality',
  area: null,
  prelim: false,
  display: 'fill',
}

const METRICS: readonly Metric[] = ['area', 'production', 'residue']
const SOURCES: readonly MapSource[] = ['mapbiomas', 'pam', 'ratio']
const LEVELS: readonly MapLevel[] = ['municipality', 'rgint', 'uf']
const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback

export function parseState(search: URLSearchParams): MonitorState {
  const year = Number(search.get('year'))
  const crop = search.get('crop')
  const area = search.get('area')
  return {
    crop: crop && /^[a-z0-9_]+$/.test(crop) ? crop : DEFAULT_STATE.crop,
    qty: pick(search.get('qty'), METRICS, DEFAULT_STATE.qty),
    source: pick(search.get('source'), SOURCES, DEFAULT_STATE.source),
    year: Number.isInteger(year) && year > 1900 ? year : null,
    level: pick(search.get('level'), LEVELS, DEFAULT_STATE.level),
    area: area && /^[A-Z0-9]{2,7}$/.test(area) ? area : null,
    prelim: search.get('prelim') === '1',
    display: search.get('display') === 'dots' ? 'dots' : 'fill',
  }
}

/** Every URL parameter the Monitor owns. Anything else in the query belongs to the page around it. */
export const MONITOR_PARAMS = ['crop', 'qty', 'source', 'level', 'year', 'area', 'prelim', 'display'] as const

/**
 * The view as a query string. With `base`, the Monitor's own parameters are written into it and every
 * other parameter (for example /map's scope, mode or tool) is kept as it was.
 */
export function serializeState(state: MonitorState, base?: URLSearchParams): string {
  const search = new URLSearchParams(base)
  MONITOR_PARAMS.forEach(key => search.delete(key))
  search.set('crop', state.crop)
  search.set('qty', state.qty)
  search.set('source', state.source)
  search.set('level', state.level)
  if (state.year !== null) search.set('year', String(state.year))
  if (state.area) search.set('area', state.area)
  if (state.prelim) search.set('prelim', '1')
  if (state.display === 'dots') search.set('display', 'dots')
  return search.toString()
}

/** The years the map can show for this view, oldest first. */
export function yearsFor(crop: Crop | undefined, state: MonitorState, preliminaryYears: number[]): number[] {
  if (!crop) return []
  const { mapbiomas, pam, residue } = crop.years
  // The ratio needs both sources: only the years their ranges share. A crop MapBiomas does not map
  // keeps PAM's years, so the API can say why there is no ratio (`unavailable`) instead of a blank.
  const range: [number, number] | null =
    state.source === 'ratio'
      ? mapbiomas && pam
        ? Math.max(mapbiomas[0], pam[0]) <= Math.min(mapbiomas[1], pam[1])
          ? [Math.max(mapbiomas[0], pam[0]), Math.min(mapbiomas[1], pam[1])]
          : null
        : pam
      : state.qty === 'residue'
        ? residue ?? pam
        : state.source === 'mapbiomas'
          ? mapbiomas ?? pam
          : pam
  if (!range) return []
  const years: number[] = []
  for (let y = range[0]; y <= range[1]; y++) if (state.prelim || !preliminaryYears.includes(y)) years.push(y)
  return years
}

export function resolveState(state: MonitorState, crops: Crop[], preliminaryYears: number[]): MonitorState {
  const crop = crops.find(c => c.code === state.crop) ?? crops[0]
  if (!crop) return state
  const next: MonitorState = { ...state, crop: crop.code }
  if (next.qty === 'residue' && !crop.has_residue) next.qty = 'area'
  if (next.source === 'ratio' && next.qty !== 'area') next.source = 'pam'
  // Residue is PAM only: MapBiomas residue is a modelled value the API does not serve (contract v0.5).
  if (next.qty === 'residue' && next.source === 'mapbiomas') next.source = 'pam'
  const years = yearsFor(crop, next, preliminaryYears)
  if (next.year === null || !years.includes(next.year)) next.year = years.length ? years[years.length - 1] : null
  return next
}
