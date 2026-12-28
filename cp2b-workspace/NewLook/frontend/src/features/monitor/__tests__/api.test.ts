/**
 * The Monitor's API layer: the gate answers 404 while the switch is off,
 * requests are built the same way every time, API errors keep their own code,
 * and the dev fixture lookup matches session A's index.
 */
import { notFound } from 'next/navigation'
import { requireMonitor } from '../gate'
import { fetchMonitor, MonitorApiError, monitorUrl, queryString } from '../api/client'
import { fixtureKey, fromFixture } from '../api/fixtures'
import index from '../__fixtures__/index.json'

jest.mock('next/navigation', () => ({ notFound: jest.fn(() => { throw new Error('NEXT_NOT_FOUND') }) }))

describe('requireMonitor', () => {
  it('answers 404 while the Monitor is switched off', () => {
    expect(() => requireMonitor(false)).toThrow('NEXT_NOT_FOUND')
    expect(notFound).toHaveBeenCalled()
  })

  it('lets the page through when it is on', () => {
    expect(() => requireMonitor(true)).not.toThrow()
  })
})

describe('requests', () => {
  it('sorts the query and leaves empty params out', () => {
    expect(queryString({ year: 2024, crop: 'soybean', area: null, q: '' })).toBe('crop=soybean&year=2024')
  })

  it('builds the URL under /api/v1/monitor', () => {
    expect(monitorUrl('map', { source: 'pam', crop: 'soybean' })).toMatch(/\/api\/v1\/monitor\/map\?crop=soybean&source=pam$/)
  })

  it('keeps the API error code, so the page can say "not in this release"', async () => {
    const json = jest.fn().mockResolvedValue({ code: 'not_in_release', message: 'residue is not in this release' })
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404, statusText: 'Not Found', json }) as jest.Mock
    await expect(fetchMonitor('timeseries', { metric: 'residue' })).rejects.toMatchObject({
      name: 'MonitorApiError',
      status: 404,
      code: 'not_in_release',
    })
  })

  it('returns the body unchanged when the request succeeds', async () => {
    const body = { release_id: 4, release_label: 'x', release_version: '0.1.0', values: { '1100015': 12492.037794546437 } }
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(body) }) as jest.Mock
    await expect(fetchMonitor('map', {})).resolves.toBe(body)
  })
})

describe('dev fixtures', () => {
  it('drops the current release from the key, as the samples were captured', () => {
    expect(fixtureKey('crops', { release: 4 }, 4)).toBe('crops')
    expect(fixtureKey('crops', { release: 3 }, 4)).toBe('crops?release=3')
    expect(
      fixtureKey('map', { year: 2024, source: 'pam', crop: 'soybean', release: 4, metric: 'area', level: 'municipality' }, 4)
    ).toBe('map?crop=soybean&level=municipality&metric=area&source=pam&year=2024')
  })

  it('finds every key it builds in session A’s index', () => {
    expect(index).toHaveProperty(fixtureKey('releases', {}))
    expect(index).toHaveProperty(fixtureKey('map', { crop: 'soybean', level: 'municipality', metric: 'area', source: 'ratio', year: 2024 }))
    expect(index).toHaveProperty(fixtureKey('timeseries', { code: '5102504', crop: 'soybean', level: 'municipality', metric: 'area' }))
    expect(index).toHaveProperty(fixtureKey('geometry', { level: 'municipality', kind: 'point', release: 4 }, 4))
  })

  it('serves one point per municipality, inside Brazil, with the outline ids', async () => {
    const points = await fromFixture<{ kind: string; features: { id: string; geometry: { type: string; coordinates: number[] } }[] }>(
      'geometry',
      { level: 'municipality', kind: 'point' }
    )
    expect(points.kind).toBe('point')
    expect(points.features).toHaveLength(5571)
    for (const f of points.features) {
      expect(f.geometry.type).toBe('Point')
      const [lon, lat] = f.geometry.coordinates
      expect(lon).toBeGreaterThan(-74.1)
      expect(lon).toBeLessThan(-28.8)
      expect(lat).toBeGreaterThan(-33.8)
      expect(lat).toBeLessThan(5.3)
    }
  })

  it('answers a captured error with its status and code', async () => {
    await expect(fromFixture('crops', { release: 3 }, 4)).rejects.toMatchObject({ status: 404, code: 'not_in_release' })
  })

  it('says when no sample exists, instead of inventing one', async () => {
    await expect(fromFixture('map', { crop: 'rice', year: 2019 }, 4)).rejects.toBeInstanceOf(MonitorApiError)
  })
})
