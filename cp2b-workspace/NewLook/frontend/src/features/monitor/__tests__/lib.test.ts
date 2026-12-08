/**
 * The Monitor's pure helpers: reading a value against the API's breaks,
 * ranking a state's units without inventing zeros, and the URL view state.
 */
import { classFor, classKeys } from '../lib/classes'
import { rankWithin, shortList } from '../lib/rank'
import { DEFAULT_STATE, parseState, resolveState, serializeState, yearsFor } from '../lib/state'
import type { Crop } from '../api/types'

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

  it('orders one state by value and leaves units without a value out', () => {
    expect(rankWithin(values, code => uf[code], 'MT')).toEqual([
      { code: 'c', value: 9, rank: 1 },
      { code: 'a', value: 5, rank: 2 },
      { code: 'e', value: 0, rank: 3 },
    ])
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
    const state = { ...DEFAULT_STATE, crop: 'sugarcane', metric: 'production' as const, year: 2023, area: '5102504', prelim: true }
    expect(parseState(new URLSearchParams(serializeState(state)))).toEqual(state)
  })

  it('falls back to defaults on values it does not know', () => {
    const parsed = parseState(new URLSearchParams('metric=nitrogen&source=x&level=planet&year=abc&area=<script>'))
    expect(parsed).toEqual(DEFAULT_STATE)
  })

  it('hides the preliminary year unless asked for it', () => {
    expect(yearsFor(soybean, DEFAULT_STATE, [2025]).at(-1)).toBe(2024)
    expect(yearsFor(soybean, { ...DEFAULT_STATE, prelim: true }, [2025]).at(-1)).toBe(2025)
  })

  it('fits the view to what the release offers', () => {
    const resolved = resolveState({ ...DEFAULT_STATE, metric: 'residue', source: 'ratio' }, [soybean], [2025])
    expect(resolved).toMatchObject({ metric: 'area', source: 'ratio', year: 2024 })
    expect(resolveState({ ...DEFAULT_STATE, metric: 'production', source: 'ratio' }, [soybean], [2025]).source).toBe('pam')
    expect(resolveState({ ...DEFAULT_STATE, crop: 'unknown' }, [soybean], []).crop).toBe('soybean')
    expect(resolveState({ ...DEFAULT_STATE, crop: 'corn_1st', source: 'mapbiomas' }, [soybean, maize], [2025]).year).toBe(2024)
  })
})
