/**
 * Regions grouped from the directory index (PR 5b design, section 5.2): one
 * slug rule with the profiles, totals that never turn absent into zero, and
 * the ranking order Lucas set (position, then population, then name).
 */
import type { IndexEntry } from '../municipalityIndex'
import {
  compareRanked,
  hasRanking,
  profileNetworkLinks,
  rankingPath,
  regionBySlug,
  regionPath,
  regionsFrom,
} from '../regionIndex'

const row = (over: Partial<IndexEntry> = {}): IndexEntry => ({
  ibge: '3521705',
  name: 'Itaberá',
  uf: 'SP',
  slug: 'itabera-sp',
  regionCode: '350004',
  regionName: 'Itapeva',
  population: 17983,
  n4: 10.6e6,
  rank: { position: 164, of: 645 },
  lastUpdated: '2026-11-28',
  ...over,
})

describe('regionsFrom', () => {
  it('groups by region and builds the slug', () => {
    const regions = regionsFrom([
      row(),
      row({ ibge: '3522406', name: 'Itapeva', lastUpdated: '2026-11-20' }),
      row({ ibge: '3509502', name: 'Campinas', regionCode: '350029', regionName: 'Campinas' }),
      row({ ibge: '3500000', regionCode: null }),
    ])
    expect(regions.map((r) => r.name)).toEqual(['Campinas', 'Itapeva'])
    const itapeva = regions[1]
    expect(itapeva).toMatchObject({ code: '350004', uf: 'SP', slug: 'itapeva-sp', lastUpdated: '2026-11-28' })
    expect(itapeva.members).toHaveLength(2)
    expect(regionPath(itapeva)).toBe('/municipalities/region/itapeva-sp')
  })

  it('round-trips every slug, accents and apostrophes included', () => {
    const regions = regionsFrom([
      row({ regionCode: '350040', regionName: "Santa Bárbara d'Oeste" }),
      row({ ibge: '3549102', regionCode: '350041', regionName: 'São João da Boa Vista' }),
      row({ ibge: '3170206', uf: 'MG', regionCode: '310060', regionName: 'Uberlândia' }),
    ])
    expect(regions.map((r) => r.slug)).toEqual(['santa-barbara-d-oeste-sp', 'sao-joao-da-boa-vista-sp', 'uberlandia-mg'])
    for (const r of regions) expect(regionBySlug(regions, r.slug)).toBe(r)
    expect(regionBySlug(regions, 'nao-existe-sp')).toBeUndefined()
  })

  it('totals: no N4 is no total, partial N4 counts the missing, population only when complete', () => {
    const [none] = regionsFrom([row({ n4: null, rank: null }), row({ ibge: '2', n4: null, rank: null })])
    expect(none.totals).toEqual({ count: 2, population: 35966, n4: null, n4Missing: 2 })
    const [partial] = regionsFrom([row({ n4: 5 }), row({ ibge: '2', n4: null, rank: null, population: null })])
    expect(partial.totals).toEqual({ count: 2, population: null, n4: 5, n4Missing: 1 })
    const [zero] = regionsFrom([row({ n4: 0 })])
    expect(zero.totals.n4).toBe(0)
  })
})

describe('compareRanked', () => {
  it('orders by position, then population, then name; unranked last', () => {
    const a = row({ name: 'Bauru', rank: { position: 1, of: 9 }, population: 100 })
    const b = row({ name: 'Ábaco', rank: { position: 1, of: 9 }, population: 100 })
    const c = row({ name: 'Cotia', rank: { position: 1, of: 9 }, population: 500 })
    const d = row({ name: 'Dois', rank: { position: 3, of: 9 }, population: 1 })
    const e = row({ name: 'Elias', rank: null, n4: null, population: 10 })
    const f = row({ name: 'Fama', rank: null, n4: null, population: null })
    const sorted = [f, e, d, a, c, b].sort(compareRanked).map((x) => x.name)
    expect(sorted).toEqual(['Cotia', 'Ábaco', 'Bauru', 'Dois', 'Elias', 'Fama'])
  })
})

describe('ranking scope', () => {
  it('exists only for SP', () => {
    expect(hasRanking('SP')).toBe(true)
    expect(hasRanking('MG')).toBe(false)
    expect(hasRanking('sp')).toBe(false)
    expect(rankingPath('SP')).toBe('/municipalities/ranking/sp')
  })
})

describe('profileNetworkLinks', () => {
  const index = {
    entries: [row(), row({ ibge: '3170206', uf: 'MG', regionCode: '310060', regionName: 'Uberlândia', rank: null, n4: null })],
    updatedThrough: '2026-11-28',
  }
  it('SP entry: region and ranking; MG entry: region only; no index: SP ranking only', () => {
    expect(profileNetworkLinks('3521705', 'SP', index)).toEqual({
      regionHref: '/municipalities/region/itapeva-sp',
      rankingHref: '/municipalities/ranking/sp',
    })
    expect(profileNetworkLinks('3170206', 'MG', index)).toEqual({
      regionHref: '/municipalities/region/uberlandia-mg',
      rankingHref: null,
    })
    expect(profileNetworkLinks('3521705', 'SP', null)).toEqual({ regionHref: null, rankingHref: '/municipalities/ranking/sp' })
    expect(profileNetworkLinks('3599999', 'SP', index).regionHref).toBeNull()
  })
})
