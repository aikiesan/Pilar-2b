/**
 * Unit edges on the Brazil map: thin translucent grey, as on the São Paulo
 * map, instead of the white (paper) edge that made the country look cut up.
 */
import type { MapResponse } from '../api/types'
import { DRAWN_EDGE } from '../lib/classes'
import { PAPER, QUIET_EDGE, UNIT_EDGE, polygonStyle } from '../lib/mapStyle'

const map = (unit: '1' | 'ha', values: Record<string, number | null>) =>
  ({ unit, values, breaks: unit === '1' ? [0.5, 0.8, 1.25, 2] : [10, 20, 30, 40] }) as unknown as MapResponse
const none = new Set<never>()
const fill = { thin: 0.3, display: 'fill' as const, hidden: none }

describe('polygonStyle opacity', () => {
  const at = (code: string, over = {}) => polygonStyle(map('ha', { a: 35, z: 0, n: null }), code, { ...fill, fillFor: () => '#112233', ...over })

  it('lets the basemap through as much as the host asks, and more where there is no value', () => {
    expect(at('a', { opacity: 0.5 }).fillOpacity).toBe(0.5)
    for (const code of ['z', 'n', 'unknown']) expect(at(code, { opacity: 0.5 }).fillOpacity).toBeCloseTo(0.3)
  })

  it('is solid when the host says nothing, as on the Monitor page', () => {
    for (const code of ['a', 'z', 'n']) expect(at(code).fillOpacity).toBe(1)
  })
})

describe('polygonStyle edges', () => {
  it('gives a coloured unit a translucent grey edge', () => {
    expect(UNIT_EDGE).toEqual({ color: DRAWN_EDGE, opacity: 0.45 })
    expect(polygonStyle(map('ha', { a: 35 }), 'a', fill)).toMatchObject({ color: DRAWN_EDGE, opacity: 0.45, weight: 0.3 })
  })

  it('keeps a visible edge on a unit with no value', () => {
    const style = polygonStyle(map('ha', {}), 'missing', fill)
    expect(style.color).not.toBe(PAPER)
    expect(style).toMatchObject(UNIT_EDGE)
  })

  it('paints with the caller fill (SP colours on /map) and keeps the grey edge', () => {
    const fillFor = (code: string) => (code === 'a' ? '#spramp' : '#nodata')
    expect(polygonStyle(map('ha', { a: 35 }), 'a', { ...fill, fillFor })).toMatchObject({
      fillColor: '#spramp',
      ...UNIT_EDGE,
    })
    // A unit the fill paints as no data keeps the grey edge too.
    expect(polygonStyle(map('ha', {}), 'missing', { ...fill, fillFor })).toMatchObject({ fillColor: '#nodata', ...UNIT_EDGE })
    // Dots and hidden classes are untouched by it.
    expect(polygonStyle(map('ha', { a: 35 }), 'a', { ...fill, display: 'dots', fillFor }).fillColor).toBe(PAPER)
  })

  it('keeps the quiet edge for hidden classes and for dots', () => {
    expect(polygonStyle(map('ha', { a: 35 }), 'a', { ...fill, hidden: new Set(['q4'] as const) }).color).toBe(QUIET_EDGE)
    expect(polygonStyle(map('ha', { a: 35 }), 'a', { ...fill, display: 'dots' }).color).toBe(QUIET_EDGE)
  })
})
