/**
 * The Monitor's pure helpers: reading a value against the API's breaks,
 * ranking a state's units without inventing zeros, and the URL view state.
 */
import { classFor, classKeys } from '../lib/classes'
import { rankWithin, shortList } from '../lib/rank'
import { DEFAULT_STATE, parseState, resolveState, serializeState, yearsFor } from '../lib/state'
import type { Crop, MapResponse } from '../api/types'
import { dotStyle, polygonStyle, PAPER } from '../lib/mapStyle'
import { CLASS_COLOR, DRAWN_EDGE } from '../lib/classes'

describe('classFor', () => {
  const breaks = [10, 20, 30, 40] as const

  it('puts a value in the class whose upper edge it is below', () => {
    expect(classFor(5, breaks, 'ha')).toBe('q1')
    expect(classFor(10, breaks, 'ha')).toBe('q2')
    expect(classFor(39.9, breaks, 'ha')).toBe('q4')
    expect(classFor(40, breaks, 'ha')).toBe('q5')
  })

  it('keeps zero and missing apart on magnitude maps', () => {
    expect(classFor(0, breaks, 't')).toBe('zero')
    expect(classFor(null, breaks, 't')).toBe('novalue')
    expect(classFor(undefined, breaks, 'ha')).toBe('novalue')
  })

  it('uses the diverging classes for the ratio and leaves a missing ratio blank', () => {
    const fixed = [0.5, 0.8, 1.25, 2]
    expect(classFor(0.3, fixed, '1')).toBe('d1')
    expect(classFor(1, fixed, '1')).toBe('d3')
    expect(classFor(2, fixed, '1')).toBe('d5')
    expect(classFor(null, fixed, '1')).toBe('blank')
  })

  it('classes nothing when the API sent no breaks', () => {
    expect(classFor(12, null, 'ha')).toBe('novalue')
    expect(classFor(1, null, '1')).toBe('blank')
  })

  it('lists five classes per kind of map', () => {
    expect(classKeys('ha')).toEqual(['q1', 'q2', 'q3', 'q4', 'q5'])
    expect(classKeys('1')).toEqual(['d1', 'd2', 'd3', 'd4', 'd5'])
  })
})

describe('rankWithin', () => {
  const uf: Record<string, string> = { a: 'MT', b: 'MT', c: 'MT', d: 'GO', e: 'MT' }
  const values = { a: 5, b: null, c: 9, d: 100, e: 0 }

  it('orders one state by value and leaves units without a value or with a 0 out', () => {
    expect(rankWithin(values, code => uf[code], 'MT')).toEqual([
      { code: 'c', value: 9, rank: 1 },
      { code: 'a', value: 5, rank: 2 },
    ])
  })

  it('keeps a 0 of the ratio, which is a value: nothing observed where area is declared', () => {
    expect(rankWithin(values, code => uf[code], 'MT', '1').map(r => r.code)).toEqual(['c', 'a', 'e'])
  })

  it('keeps the selected unit in the short list when it ranks low', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ code: `m${i}`, value: 12 - i, rank: i + 1 }))
    expect(shortList(rows, 'm10', 8).map(r => r.code)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm10'])
    expect(shortList(rows, 'm2', 8)).toHaveLength(8)
  })
})

describe('view state in the URL', () => {
  const soybean: Crop = {
    code: 'soybean',
    has_observed: true,
    has_residue: false,
    years: { mapbiomas: [2018, 2025], pam: [2018, 2025], residue: null },
  }
  const maize: Crop = { ...soybean, code: 'corn_1st', has_observed: false, years: { mapbiomas: null, pam: [2018, 2025], residue: null } }

  it('round-trips a full view', () => {
    const state = { ...DEFAULT_STATE, crop: 'sugarcane', qty: 'production' as const, year: 2023, area: '5102504', prelim: true, display: 'dots' as const }
    expect(parseState(new URLSearchParams(serializeState(state)))).toEqual(state)
  })

  it('keeps the page’s own parameters when it writes the view', () => {
    const base = new URLSearchParams('scope=35&mode=dots&tool=compare&metric=biogas&crop=maize&qty=production')
    const written = new URLSearchParams(serializeState({ ...DEFAULT_STATE, year: 2024 }, base))
    expect(written.get('scope')).toBe('35')
    expect(written.get('mode')).toBe('dots')
    expect(written.get('tool')).toBe('compare')
    // /map's own `metric` is not the Monitor's: it is left alone.
    expect(written.get('metric')).toBe('biogas')
    // The Monitor's parameters are replaced, never doubled.
    expect(written.getAll('crop')).toEqual(['soybean'])
    expect(written.getAll('qty')).toEqual(['area'])
    expect(parseState(written)).toEqual({ ...DEFAULT_STATE, year: 2024 })
  })

  it('drops its own optional parameters when the view no longer has them', () => {
    const base = new URLSearchParams('scope=35&area=5102504&prelim=1&display=dots')
    expect(serializeState(DEFAULT_STATE, base)).toBe('scope=35&crop=soybean&qty=area&source=pam&level=municipality')
  })

  it('falls back to defaults on values it does not know', () => {
    const parsed = parseState(new URLSearchParams('qty=nitrogen&source=x&level=planet&year=abc&area=<script>'))
    expect(parsed).toEqual(DEFAULT_STATE)
  })

  it('hides the preliminary year unless asked for it', () => {
    expect(yearsFor(soybean, DEFAULT_STATE, [2025]).at(-1)).toBe(2024)
    expect(yearsFor(soybean, { ...DEFAULT_STATE, prelim: true }, [2025]).at(-1)).toBe(2025)
  })

  it('offers ratio years only where both MapBiomas and PAM have data', () => {
    const second: Crop = { code: 'corn_2nd', has_observed: true, has_residue: false, years: { mapbiomas: [2010, 2024], pam: [2008, 2025], residue: null } }
    const ratio = yearsFor(second, { ...DEFAULT_STATE, source: 'ratio', prelim: true }, [2025])
    expect([ratio[0], ratio.at(-1)]).toEqual([2010, 2024])
    // No MapBiomas class: PAM's years, so the API can answer why there is no ratio.
    expect(yearsFor({ ...second, years: { ...second.years, mapbiomas: null } }, { ...DEFAULT_STATE, source: 'ratio' }, []).at(-1)).toBe(2025)
  })

  it('fits the view to what the release offers', () => {
    const resolved = resolveState({ ...DEFAULT_STATE, qty: 'residue', source: 'ratio' }, [soybean], [2025])
    expect(resolved).toMatchObject({ qty: 'area', source: 'ratio', year: 2024 })
    expect(resolveState({ ...DEFAULT_STATE, qty: 'production', source: 'ratio' }, [soybean], [2025]).source).toBe('pam')
    expect(resolveState({ ...DEFAULT_STATE, crop: 'unknown' }, [soybean], []).crop).toBe('soybean')
    expect(resolveState({ ...DEFAULT_STATE, crop: 'corn_1st', source: 'mapbiomas' }, [soybean, maize], [2025]).year).toBe(2024)
  })

  it('draws residue from PAM only, over the residue years (contract v0.5)', () => {
    const cane: Crop = { code: 'sugarcane', has_observed: true, has_residue: true, years: { mapbiomas: [2008, 2024], pam: [2008, 2025], residue: [2010, 2023] } }
    // MapBiomas residue is a modelled value the API answers 400 for: the view moves to PAM.
    expect(resolveState({ ...DEFAULT_STATE, crop: 'sugarcane', qty: 'residue', source: 'mapbiomas' }, [cane], []).source).toBe('pam')
    const years = yearsFor(cane, { ...DEFAULT_STATE, crop: 'sugarcane', qty: 'residue' }, [])
    expect([years[0], years.at(-1)]).toEqual([2010, 2023])
  })
})

describe('map styles', () => {
  const map = (unit: '1' | 'ha', values: Record<string, number | null>) =>
    ({ unit, values, breaks: unit === '1' ? [0.5, 0.8, 1.25, 2] : [10, 20, 30, 40] }) as unknown as MapResponse
  const none = new Set<never>()

  it('fills a unit with its class, and outlines every drawn ratio so the grey midpoint never reads as blank', () => {
    expect(polygonStyle(map('ha', { a: 35 }), 'a', { thin: 0.3, display: 'fill', hidden: none }).fillColor).toBe(CLASS_COLOR.q4)
    const ratio = polygonStyle(map('1', { a: 1, b: null }), 'a', { thin: 0.3, display: 'fill', hidden: none })
    expect(ratio).toMatchObject({ fillColor: CLASS_COLOR.d3, color: DRAWN_EDGE })
    expect(polygonStyle(map('1', { b: null }), 'b', { thin: 0.3, display: 'fill', hidden: none }).fillColor).toBe(CLASS_COLOR.blank)
  })

  it('draws a zero exactly as a missing value, so the two never look different', () => {
    const m = map('ha', { a: 35, z: 0, n: null })
    const fill = { thin: 0.3, display: 'fill' as const, hidden: none }
    expect(polygonStyle(m, 'z', fill)).toEqual(polygonStyle(m, 'n', fill))
    expect(polygonStyle(m, 'z', { ...fill, opacity: 0.7 })).toEqual(polygonStyle(m, 'n', { ...fill, opacity: 0.7 }))
  })

  it('draws a hidden class as paper', () => {
    expect(polygonStyle(map('ha', { a: 35 }), 'a', { thin: 0.3, display: 'fill', hidden: new Set(['q4'] as const) }).fillColor).toBe(PAPER)
  })

  it('in dots mode leaves polygons as paper and gives a dot only to units with a class', () => {
    const m = map('ha', { a: 35, z: 0, n: null })
    expect(polygonStyle(m, 'a', { thin: 0.3, display: 'dots', hidden: none }).fillColor).toBe(PAPER)
    expect(dotStyle(m, 'a', none)).toMatchObject({ fillColor: CLASS_COLOR.q4 })
    expect(dotStyle(m, 'z', none)).toBeNull()
    expect(dotStyle(m, 'n', none)).toBeNull()
    expect(dotStyle(m, 'a', new Set(['q4'] as const))).toBeNull()
  })
})
