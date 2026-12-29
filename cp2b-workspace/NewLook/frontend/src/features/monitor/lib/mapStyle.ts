/**
 * How each unit is drawn, as plain data (Leaflet path options), so it can be
 * tested without a map. One meaning per line style (MONITOR_STYLE_REFERENCES §4):
 * - solid thick ink = the selected unit;
 * - ink hairline = state boundaries;
 * - translucent grey hairline = the edge between units (UNIT_EDGE);
 * - dashed = a boundary that is not a data unit (the graticule; reach rings later);
 * - translucent circle = a node (the selected unit's centre).
 *
 * "Fill" colours the polygon by its class. "Dots" leaves every polygon as
 * paper and puts one dot at its centre in the class colour, so large
 * municipalities stop dominating the picture. A class the reader hid in the
 * legend is drawn as paper in both modes.
 */
import { noDataOpacity } from '@/lib/mapOpacity'
import type { MapResponse } from '../api/types'
import { CLASS_COLOR, DRAWN_EDGE, classFor, type ClassKey } from './classes'

export type Display = 'fill' | 'dots'

export interface PathStyle {
  fillColor: string
  fillOpacity: number
  color: string
  weight: number
  opacity: number
}

export const PAPER = '#FFFFFF'
export const QUIET_EDGE = '#C9D3D8'
export const GRID = { color: '#7D8C93', weight: 0.6, dashArray: '2 5', opacity: 0.9 } as const
/**
 * The edge between units: thin translucent grey, as on the São Paulo map. A
 * paper (white) edge cut the country into tiles and showed every gap between
 * neighbouring outlines.
 */
export const UNIT_EDGE = { color: DRAWN_EDGE, opacity: 0.45 } as const

export function unitClass(values: MapResponse | undefined, code: string): ClassKey | null {
  if (!values || values.unavailable) return null
  return classFor(values.values[code], values.breaks, values.unit)
}

export function polygonStyle(
  values: MapResponse | undefined,
  code: string,
  options: {
    thin: number
    display: Display
    hidden: ReadonlySet<ClassKey>
    /**
     * The fill of a unit, from the host: /map paints the Monitor with São Paulo's
     * colours (lib/cropClasses) instead of this file's palette. The edges, dots
     * and hidden classes keep this file's rules.
     */
    fillFor?: (code: string) => string
    /** How strongly the colours cover the basemap (0-1); absent, they are solid, as on the Monitor's own page. */
    opacity?: number
  }
): PathStyle {
  const { thin, display, hidden, fillFor, opacity = 1 } = options
  const cls = unitClass(values, code)
  const quiet = opacity < 1 ? noDataOpacity(opacity) : 1
  const fillOpacity = cls === null || cls === 'novalue' || cls === 'zero' || cls === 'blank' ? quiet : opacity
  if (display === 'dots') return { fillColor: PAPER, fillOpacity: opacity, color: QUIET_EDGE, weight: thin, opacity: 1 }
  if (fillFor && values?.unit !== '1' && !(cls !== null && hidden.has(cls))) {
    return { fillColor: fillFor(code), fillOpacity, ...UNIT_EDGE, weight: thin }
  }
  if (cls === null) return { fillColor: CLASS_COLOR.novalue, fillOpacity, ...UNIT_EDGE, weight: thin }
  if (hidden.has(cls)) return { fillColor: PAPER, fillOpacity: opacity, color: QUIET_EDGE, weight: thin, opacity: 1 }
  if (values?.unit === '1') {
    const blank = fillFor?.(code) ?? CLASS_COLOR.blank
    return cls === 'blank'
      ? { fillColor: blank, fillOpacity, color: blank, weight: thin, opacity: 1 }
      : { fillColor: fillFor?.(code) ?? CLASS_COLOR[cls], fillOpacity, color: DRAWN_EDGE, weight: thin + 0.2, opacity: 1 }
  }
  return { fillColor: CLASS_COLOR[cls], fillOpacity, ...UNIT_EDGE, weight: thin }
}

/** The dot for a unit in "Dots" mode, or null: no value, zero, a blank ratio and hidden classes get none. */
export function dotStyle(
  values: MapResponse | undefined,
  code: string,
  hidden: ReadonlySet<ClassKey>
): (PathStyle & { radius: number }) | null {
  const cls = unitClass(values, code)
  if (cls === null || cls === 'novalue' || cls === 'blank' || cls === 'zero' || hidden.has(cls)) return null
  return { fillColor: CLASS_COLOR[cls], fillOpacity: 1, color: '#1E3E4C', weight: 0.5, opacity: 1, radius: 3.5 }
}
