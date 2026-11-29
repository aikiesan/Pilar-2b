/** The region map read (PR 5b design, section 5.1): geometry only, 10 s budget. */
import { loadRegionMap, regionMapFrom } from '../regionMap'
import { serverGetJson } from '../serverApi'

jest.mock('../serverApi', () => ({ serverGetJson: jest.fn() }))
const get = serverGetJson as jest.MockedFunction<typeof serverGetJson>

const body = {
  region: { code: '350004', name: 'Itapeva', uf: 'SP' },
  map: {
    viewbox: '0 0 760 560',
    members: [{ ibge_code: '3521705', name: 'Itaberá', d: 'M0 0L1 1Z' }],
    others: [{ ibge_code: '4126306', name: 'Sengés', uf: 'PR', d: 'M2 2L3 3Z' }],
    states: [{ uf: 'PR', d: 'M4 4L5 5' }],
    labels: [{ text: 'Itaberá', x: 10, y: 20, kind: 'member' }],
    scale: { km: 20, px: 90 },
  },
}

it('parses a body', () => {
  const out = regionMapFrom(body)!
  expect(out.region).toEqual({ code: '350004', name: 'Itapeva', uf: 'SP' })
  expect(out.map.members).toEqual([{ ibge: '3521705', name: 'Itaberá', uf: '', d: 'M0 0L1 1Z' }])
  expect(out.map.others[0]).toMatchObject({ ibge: '4126306', uf: 'PR' })
  expect(out.map.labels).toEqual([{ text: 'Itaberá', x: 10, y: 20, kind: 'member' }])
  expect(out.map.scale).toEqual({ km: 20, px: 90 })
})

it('is null for a body without map.members', () => {
  expect(regionMapFrom({ region: body.region, map: {} })).toBeNull()
  expect(regionMapFrom(null)).toBeNull()
})

it('asks the region path with a 10 s timeout', async () => {
  get.mockResolvedValue(body)
  expect((await loadRegionMap('350004'))!.region.name).toBe('Itapeva')
  expect(get).toHaveBeenCalledWith('/municipalities/regions/350004/map', { timeoutMs: 10000 })
})
