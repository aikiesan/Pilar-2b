/**
 * The municipality index (PR 5a design, section 2): the compact directory the
 * sitemap dates and the region and ranking pages read. Public scope only,
 * readable addresses built here, absent is not zero.
 */
import { indexFrom, municipalityIndex, resetMunicipalityIndex } from '../municipalityIndex'
import { serverGetJson } from '../serverApi'

jest.mock('../serverApi', () => ({ serverGetJson: jest.fn() }))
const get = serverGetJson as jest.MockedFunction<typeof serverGetJson>

const row = (over: Record<string, unknown> = {}) => ({
  ibge_code: '3521705',
  name: 'Itaberá',
  uf: 'SP',
  immediate_region_code: '350004',
  immediate_region: 'Itapeva',
  population: 17983,
  n4: 10.6e6,
  rank: { position: 164, of: 645 },
  last_updated: '2026-11-28',
  ...over,
})

describe('indexFrom', () => {
  it('maps every field and builds the readable address', () => {
    const out = indexFrom({ data: [row()], updated_through: '2026-11-28' })!
    expect(out.updatedThrough).toBe('2026-11-28')
    expect(out.entries).toEqual([
      {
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
      },
    ])
  })

  it('keeps a served 0 and its rank; null stays null', () => {
    const { entries } = indexFrom({
      data: [
        row({ ibge_code: '3552007', name: 'Silveiras', n4: 0, rank: { position: 620, of: 645 } }),
        row({ ibge_code: '3170206', name: 'Uberlândia', uf: 'MG', n4: null, rank: null, population: null }),
      ],
    })!
    expect(entries[0]).toMatchObject({ n4: 0, rank: { position: 620, of: 645 } })
    expect(entries[1]).toMatchObject({ n4: null, rank: null, population: null, slug: 'uberlandia-mg' })
  })

  it('drops rows outside the public scope or without a code or a name', () => {
    const { entries } = indexFrom({
      data: [row({ ibge_code: '4128500', uf: 'PR', name: 'Wenceslau Braz' }), row({ ibge_code: '35', name: 'X' }), row({ name: null }), row()],
    })!
    expect(entries.map((e) => e.ibge)).toEqual(['3521705'])
  })

  it('is null for a body without a data array', () => {
    expect(indexFrom({ nope: 1 })).toBeNull()
    expect(indexFrom(null)).toBeNull()
  })
})

describe('municipalityIndex', () => {
  beforeEach(() => {
    resetMunicipalityIndex()
    get.mockReset()
    jest.useFakeTimers({ now: new Date('2026-11-29T12:00:00Z') })
  })
  afterEach(() => jest.useRealTimers())

  it('asks for the public states and caches for an hour', async () => {
    get.mockResolvedValue({ data: [row()], updated_through: '2026-11-28' })
    expect((await municipalityIndex())!.entries).toHaveLength(1)
    expect(get).toHaveBeenCalledWith('/municipalities/directory?uf=SP,MG')
    jest.advanceTimersByTime(59 * 60 * 1000)
    await municipalityIndex()
    expect(get).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(2 * 60 * 1000)
    await municipalityIndex()
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('is null when the read fails and tries again after a minute', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValue({ data: [row()] })
    expect(await municipalityIndex()).toBeNull()
    await municipalityIndex()
    expect(get).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(61 * 1000)
    expect((await municipalityIndex())!.entries).toHaveLength(1)
  })
})
