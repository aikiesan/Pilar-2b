/**
 * The map on the share image (PR 5a design, section 3): the municipality in
 * terra-600 over its neighbours in grey, the state border as a line; nothing
 * that would be unreadable at thumbnail size, and no map rather than a broken one.
 */
import fixture from './fixtures/profile-3521705.json'
import { profileDataFrom } from '../profileData'
import { shareMapShapes } from '../shareImageMap'

const map = profileDataFrom(fixture)!.place.map!

describe('shareMapShapes', () => {
  it("keeps the map's frame", () => {
    expect(shareMapShapes(map)!.viewBox).toBe(map.viewbox)
  })

  it('draws neighbours, then state borders, then the municipality on top', () => {
    const { paths } = shareMapShapes(map)!
    const drawn = map.neighbours.filter((n) => n.d).length + map.states.filter((s) => s.d).length + 1
    expect(paths).toHaveLength(drawn)
    expect(paths[paths.length - 1]).toMatchObject({ d: map.self!.d, fill: '#00573A' })
    const neighbours = paths.slice(0, map.neighbours.length)
    expect(new Set(neighbours.map((p) => p.fill)).size).toBe(1)
    expect(neighbours[0].fill).not.toBe('#00573A')
  })

  it('draws state borders as lines, not fills', () => {
    const states = { ...map, states: [{ uf: 'PR', d: 'M0 0L10 10' }] }
    const { paths } = shareMapShapes(states)!
    expect(paths.find((p) => p.d === 'M0 0L10 10')).toMatchObject({ fill: 'none' })
  })

  it('skips empty outlines', () => {
    const gaps = { ...map, neighbours: [...map.neighbours, { ibge: '1', name: 'X', uf: 'SP', d: '' }] }
    expect(shareMapShapes(gaps)!.paths.every((p) => p.d)).toBe(true)
  })

  it('is null without a map or without the municipality', () => {
    expect(shareMapShapes(null)).toBeNull()
    expect(shareMapShapes(undefined)).toBeNull()
    expect(shareMapShapes({ ...map, self: null })).toBeNull()
  })
})
