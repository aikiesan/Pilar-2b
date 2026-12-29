/**
 * Which legend class a value falls in, given the API's breaks.
 *
 * The breaks themselves always come from the API (/map `breaks`, computed by
 * bbp or, for now, by the API: contract C1). This only compares a value with
 * them, the way a legend is read. It computes no statistic.
 *
 * Colours are hex, not CSS variables: Leaflet's canvas renderer and the SVG
 * export both need literal colours. They mirror the "Survey atlas" tokens in
 * MONITOR_SESSION_B_REPORT.md (terra ramp for magnitude, PAM orange → grey →
 * MapBiomas blue for the ratio), validated with the dataviz script.
 */
import type { Unit } from '../api/types'

export type ClassKey =
  | 'q1' | 'q2' | 'q3' | 'q4' | 'q5'
  | 'd1' | 'd2' | 'd3' | 'd4' | 'd5'
  | 'zero'
  | 'novalue'
  | 'blank'

export const CLASS_COLOR: Record<ClassKey, string> = {
  q1: '#B0DBC2',
  q2: '#80C29D',
  q3: '#47A475',
  q4: '#178257',
  q5: '#004A31',
  d1: '#C0610B',
  d2: '#E8B48A',
  d3: '#E6EAEC',
  d4: '#9CBFDC',
  d5: '#1F6AA5',
  /**
   * Magnitude maps: zero or not reported, one colour. bbp drops all-zero rows, so a
   * served 0 and a missing row can be the same case and must look the same.
   */
  zero: '#E1E7EA',
  novalue: '#E1E7EA',
  /** Ratio maps: no ratio, left as the map's own paper. */
  blank: '#F4F7F8',
}

/** Outline of every unit that has a ratio, so the grey midpoint never reads as blank (R14). */
export const DRAWN_EDGE = '#7D8C93'
export const SOURCE_COLOR = { mapbiomas: '#1F6AA5', pam: '#C0610B' } as const
export const INK = '#1E3E4C'

export function classFor(
  value: number | null | undefined,
  breaks: readonly number[] | null,
  unit: Unit
): ClassKey {
  const ratio = unit === '1'
  if (value === null || value === undefined || Number.isNaN(value)) return ratio ? 'blank' : 'novalue'
  if (!ratio && value === 0) return 'zero'
  if (!breaks || breaks.length !== 4) return ratio ? 'blank' : 'novalue'
  const below = breaks.findIndex(edge => value < edge)
  const index = below === -1 ? 5 : below + 1
  return `${ratio ? 'd' : 'q'}${index}` as ClassKey
}

/**
 * A crop value as the words beside the map show it: a 0 reads as "zero or not
 * reported", like the class it is drawn in. A ratio of 0 is a figure. Not for
 * herds and waste, whose zeros are reported.
 */
export const shownValue = (value: number | null | undefined, unit: Unit): number | null =>
  value === undefined || (value === 0 && unit !== '1') ? null : value

/** The five class keys of a map, lowest first. */
export const classKeys = (unit: Unit): ClassKey[] =>
  unit === '1' ? ['d1', 'd2', 'd3', 'd4', 'd5'] : ['q1', 'q2', 'q3', 'q4', 'q5']
