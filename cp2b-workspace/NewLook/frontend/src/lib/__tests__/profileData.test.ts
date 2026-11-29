/**
 * The /profile body (PR 2) read into the page's typed, nullable data. Absent
 * is never 0: a section the API did not serve, or served malformed, is null.
 * The fixture is Itaberá (3521705) as the local API serves it.
 */
import fixture from './fixtures/profile-3521705.json'
import { profileDataFrom } from '../profileData'

describe('profileDataFrom', () => {
  it('reads Itaberá', () => {
    const p = profileDataFrom(fixture)!
    expect(p.ibge).toBe('3521705')
    expect(p.regions).toEqual({ immediate: 'Itapeva', intermediate: 'Sorocaba' })
    expect(p.place.nearestCity).toEqual({ ibge: '3522406', name: 'Itapeva', km: 24.6 })
    expect(p.place.capital?.km).toBe(246.1)
    expect(p.people?.population).toBe(17983)
    expect(p.people?.history[0]).toEqual({ year: 1970, pop: 14585 })
    expect(p.people?.pyramid).toHaveLength(17)
    expect(p.land?.years).toHaveLength(41)
    expect(p.land?.series.soy?.at(-1)).toBe(57546.6)
    expect(p.production?.crops[0]).toEqual({ key: 'pam_soja_em_grao', t: 163463 })
    expect(p.production?.cropsYear).toBe(2023)
    expect(p.production?.herds?.year).toBe(2024)
    expect(p.place.map?.labels.some((l) => l.kind === 'city' && l.anchor === 'start')).toBe(true)
    expect(p.place.map?.points.nearestCity).toEqual([456.1, 328.3])
    expect(p.place.inset?.selfPoint).toEqual([99, 108])
    expect(p.available).toEqual({ people: true, land: true, production: true, energy: true })
  })

  it('is null for a body that is not a profile', () => {
    expect(profileDataFrom(null)).toBeNull()
    expect(profileDataFrom({ detail: 'Not found' })).toBeNull()
  })

  it('keeps absent sections null and drops a land series that does not fit its years', () => {
    const p = profileDataFrom({
      ...fixture,
      people: null,
      production: null,
      land: { years: [1985], series: { soy: ['x'] }, unit: 'ha' },
    })!
    expect(p.people).toBeNull()
    expect(p.production).toBeNull()
    expect(p.land).toBeNull()
    expect(p.place.map).not.toBeNull()
  })

  it('drops a history point, pyramid row or crop that is not a number', () => {
    const p = profileDataFrom({
      ...fixture,
      people: {
        ...fixture.people,
        history: [{ year: 1970, pop: null }, { year: 1980, pop: 16399 }],
        pyramid: [{ age: '0-4', m: 'x', f: 1 }, { age: '5-9', m: 586, f: 561 }],
      },
      production: { ...fixture.production, crops: [{ key: 'pam_soja_em_grao', t: null }] },
    })!
    expect(p.people?.history).toEqual([{ year: 1980, pop: 16399 }])
    expect(p.people?.pyramid).toEqual([{ age: '5-9', m: 586, f: 561 }])
    expect(p.production?.crops).toEqual([])
  })

  it('keeps the capital and reference city null when not served', () => {
    const p = profileDataFrom({ ...fixture, place: { ...fixture.place, nearest_city: null, capital: null } })!
    expect(p.place.nearestCity).toBeNull()
    expect(p.place.capital).toBeNull()
  })
})
