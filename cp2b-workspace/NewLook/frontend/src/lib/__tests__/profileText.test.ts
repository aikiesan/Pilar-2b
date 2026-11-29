/**
 * The sentences the profile page writes from its numbers (spec section 3 and 5):
 * every clause comes from a served figure, a missing figure drops its clause,
 * and pt-BR and English are templates, not a translation of each other.
 * Itaberá is the real fixture; the other places are small literals carrying
 * the values measured on the local API (28/11/2026).
 */
import fixture from './fixtures/profile-3521705.json'
import ptBR from '../../../messages/pt-BR.json'
import en from '../../../messages/en.json'
import { LAND_GROUPS, HERD_KEYS, profileDataFrom, type ProfileData } from '../profileData'
import {
  PAM_CROP_KEYS,
  answerParagraph,
  fallbackAnswer,
  historyTrend,
  landCrossing,
  landHeadline,
  landLede,
  neighbourNames,
  pathBounds,
  peopleHeadline,
  peopleLede,
  productionHeadline,
  productionLede,
  profileSections,
  shareOver60,
  statePosition,
} from '../profileText'
import { formatterFor, translatorFor } from '@/test/messageTranslator'

const t = translatorFor('pt-BR')
const f = formatterFor('pt-BR')
const tEn = translatorFor('en')
const fEn = formatterFor('en')

const itabera = profileDataFrom(fixture)!

/** A profile like Itaberá's with the given parts replaced. */
function place(over: Partial<ProfileData> & { inset?: ProfileData['place']['inset'] } = {}): ProfileData {
  const { inset, ...rest } = over
  return {
    ...itabera,
    ...rest,
    place: { ...itabera.place, ...(rest.place ?? {}), ...(inset !== undefined ? { inset } : {}) },
  }
}

const insetAt = (x: number, y: number, box = 'M 8 6 L 212 143') => ({
  viewbox: '0 0 220 150', state: box, region: null, self: null, selfPoint: [x, y] as [number, number], capitalPoint: null,
})
const shape = (name: string, uf = 'SP', inScope = true) => ({ ibge: '3500000', name, uf, d: 'M0 0Z', inScope })

const saoPaulo = place({
  ibge: '3550308',
  name: 'São Paulo',
  regions: { immediate: 'São Paulo', intermediate: 'São Paulo' },
  place: {
    nearestCity: null,
    capital: null,
    inset: insetAt(8 + 0.72 * 204, 6 + 0.7 * 137),
    map: { ...itabera.place.map!, neighbours: Array.from({ length: 23 }, (_, i) => shape(`Vizinho ${String(i).padStart(2, '0')}`)) },
  },
})
const uberlandia = place({
  ibge: '3170206',
  name: 'Uberlândia',
  uf: 'MG',
  regions: { immediate: 'Uberlândia', intermediate: 'Uberlândia' },
  place: {
    nearestCity: null,
    capital: { ibge: '3106200', name: 'Belo Horizonte', km: 468.8 },
    inset: insetAt(26 + 0.24 * 168, 6 + 0.55 * 138, 'M 26 6 L 194 144'),
    map: itabera.place.map,
  },
  land: { years: [1985, 2025], series: { pasture: [300, 250], soy: [10, 200], forest: [100, 100] } },
})
const ilhaComprida = place({
  ibge: '3520426',
  name: 'Ilha Comprida',
  people: {
    ...itabera.people!,
    history: [
      { year: 2000, pop: 6704 },
      { year: 2010, pop: 9025 },
      { year: 2022, pop: 13419 },
    ],
  },
  land: { years: [1985, 2018, 2025], series: { forest: [900, 900, 900], pasture: [50, 10, 5], crops: [10, 20, 30] } },
  available: { people: true, land: true, production: false, energy: true },
})

describe('pathBounds and statePosition', () => {
  it('reads the bounds of an SVG path', () => {
    expect(pathBounds('M 8 6 L 212 143 100 50 Z')).toEqual({ minX: 8, maxX: 212, minY: 6, maxY: 143 })
    expect(pathBounds('')).toBeNull()
  })

  it('places the municipality inside its state by compass point', () => {
    expect(statePosition(itabera.place.inset)).toBe('south')
    expect(statePosition(uberlandia.place.inset)).toBe('west')
    expect(statePosition(saoPaulo.place.inset)).toBe('southeast')
    expect(statePosition(insetAt(110, 74))).toBe('center')
    expect(statePosition(null)).toBeNull()
  })
})

describe('answerParagraph', () => {
  it('says where Itaberá is, in both languages', () => {
    expect(answerParagraph(itabera, 'São Paulo', t, f)).toBe(
      'Itaberá fica no sul do estado de São Paulo, a 25 km de Itapeva e 246 km da capital, em linha reta. ' +
        'Faz limite com Coronel Macedo, Itaí, Itapeva, Itaporanga, Itararé e Riversul.',
    )
    expect(answerParagraph(itabera, 'São Paulo', tEn, fEn)).toBe(
      'Itaberá is in the south of São Paulo state, 25 km from Itapeva and 246 km from the state capital, as the crow flies. ' +
        'It borders Coronel Macedo, Itaí, Itapeva, Itaporanga, Itararé, and Riversul.',
    )
  })

  it('calls the capital the capital and lists six neighbours and the rest as a count', () => {
    expect(answerParagraph(saoPaulo, 'São Paulo', t, f)).toMatch(
      /^São Paulo é a capital do estado de São Paulo, no sudeste do estado\. Faz limite com .+ e mais 17\.$/,
    )
  })

  it('gives only the capital distance to a seat of both regions', () => {
    expect(answerParagraph(uberlandia, 'Minas Gerais', t, f)).toMatch(
      /^Uberlândia fica no oeste do estado de Minas Gerais, a 469 km da capital, em linha reta\./,
    )
  })

  it('says the capital distance once when the reference city is the capital', () => {
    const sp = { ibge: '3550308', name: 'São Paulo', km: 12.1 }
    const text = answerParagraph(place({ place: { ...itabera.place, nearestCity: sp, capital: sp } }), 'São Paulo', t, f)
    expect(text).toContain('a 12 km da capital, em linha reta.')
    expect(text).not.toContain('de São Paulo e')
  })

  it('names the region when the reference city is the intermediate seat', () => {
    const text = answerParagraph(
      place({ place: { ...itabera.place, nearestCity: { ibge: '3552205', name: 'Sorocaba', km: 101.2 } } }),
      'São Paulo',
      t,
      f,
    )
    expect(text).toContain('no sul do estado de São Paulo, na região de Itapeva, a 101 km de Sorocaba')
  })

  it('reads a composite or misspelled IBGE region name as its seat, adding no region clause', () => {
    const ubatuba = place({
      name: 'Ubatuba',
      regions: { immediate: 'Caraguatatuba - Ubatuba - São Sebastião', intermediate: 'São José dos Campos' },
      place: { ...itabera.place, nearestCity: { ibge: '3510500', name: 'Caraguatatuba', km: 41.6 } },
    })
    expect(answerParagraph(ubatuba, 'São Paulo', t, f)).toContain('no sul do estado de São Paulo, a 42 km de Caraguatatuba e')
    const matias = place({
      name: 'Matias Barbosa',
      uf: 'MG',
      regions: { immediate: 'Juíz de Fora', intermediate: 'Juíz de Fora' },
      place: { ...itabera.place, nearestCity: { ibge: '3136702', name: 'Juiz de Fora', km: 20.3 } },
    })
    const text = answerParagraph(matias, 'Minas Gerais', t, f)
    expect(text).not.toContain('Juíz')
    expect(text).toContain('Minas Gerais, a 20 km de Juiz de Fora e')
  })

  it('adds no region clause to the seat of its own immediate region', () => {
    const itapeva = place({
      name: 'Itapeva',
      regions: { immediate: 'Itapeva', intermediate: 'Sorocaba' },
      place: { ...itabera.place, nearestCity: { ibge: '3552205', name: 'Sorocaba', km: 101.2 } },
    })
    expect(answerParagraph(itapeva, 'São Paulo', t, f)).toContain('no sul do estado de São Paulo, a 101 km de Sorocaba e')
  })

  it('keeps the reference city distance when the capital distance is not served', () => {
    const text = answerParagraph(place({ place: { ...itabera.place, capital: null } }), 'São Paulo', t, f)
    expect(text).toMatch(/^Itaberá fica no sul do estado de São Paulo, a 25 km de Itapeva, em linha reta\. /)
  })

  it('keeps the region when there is no reference city', () => {
    const text = answerParagraph(
      place({ regions: { immediate: 'Sorocaba', intermediate: 'Sorocaba' }, place: { ...itabera.place, nearestCity: null } }),
      'São Paulo',
      t,
      f,
    )
    expect(text).toMatch(/^Itaberá fica no sul do estado de São Paulo, na região de Sorocaba, a 246 km da capital, em linha reta\. /)
  })

  it('does not call a municipality the capital because its capital is missing', () => {
    const text = answerParagraph(place({ place: { ...itabera.place, nearestCity: null, capital: null } }), 'São Paulo', t, f)
    expect(text).toMatch(/^Itaberá fica no sul do estado de São Paulo, na região de Itapeva\. Faz limite/)
    expect(text).not.toContain('capital')
  })

  it('drops the position when the inset is missing, and the borders without neighbours', () => {
    const text = answerParagraph(
      place({ place: { ...itabera.place, inset: null, map: { ...itabera.place.map!, neighbours: [] } } }),
      'São Paulo',
      t,
      f,
    )
    expect(text).toBe('Itaberá fica no estado de São Paulo, a 25 km de Itapeva e 246 km da capital, em linha reta.')
  })

  it('marks a neighbour of another state with its UF', () => {
    const map = { ...itabera.place.map!, neighbours: [shape('Sengés', 'PR', false), shape('Itapeva')] }
    expect(neighbourNames(map, 'SP', 'pt-BR')).toEqual(['Itapeva', 'Sengés (PR)'])
  })
})

describe('fallbackAnswer', () => {
  it('still places the municipality from /metrics and the seat when /profile is missing', () => {
    expect(fallbackAnswer('Itaberá', 'São Paulo', 'Itapeva', { name: 'Itapeva', km: 25 }, t, f)).toBe(
      'Itaberá fica no estado de São Paulo, a 25 km de Itapeva, em linha reta.',
    )
    expect(fallbackAnswer('Riversul', 'São Paulo', 'Itapeva', { name: 'Itapeva', km: 40 }, tEn, fEn)).toBe(
      'Riversul is in São Paulo state, 40 km from Itapeva, as the crow flies.',
    )
    expect(fallbackAnswer('Itaberá', 'São Paulo', 'Itapeva', null, t, f)).toBe(
      'Itaberá fica no estado de São Paulo, na região de Itapeva.',
    )
    expect(fallbackAnswer('Itaberá', 'São Paulo', null, null, t, f)).toBe('Itaberá fica no estado de São Paulo.')
  })
})

describe('people', () => {
  it('reads the history trend', () => {
    expect(historyTrend(itabera.people!.history)).toEqual({ kind: 'peaked', peakYear: 2000, firstYear: 1970 })
    expect(historyTrend(ilhaComprida.people!.history)).toEqual({ kind: 'grew', peakYear: 2022, firstYear: 2000 })
    expect(historyTrend([{ year: 2010, pop: 100 }, { year: 2022, pop: 99 }])?.kind).toBe('stable')
    expect(historyTrend([{ year: 2022, pop: 100 }])).toBeNull()
    expect(historyTrend([{ year: 1970, pop: 9000 }, { year: 2022, pop: 6000 }])?.kind).toBe('declined')
  })

  it('counts the share aged 60 or more', () => {
    expect(shareOver60(itabera.people!.pyramid)).toBeCloseTo(0.176, 3)
    expect(shareOver60([])).toBeNull()
  })

  it('writes the headline and lede', () => {
    expect(peopleHeadline(itabera, t, f)).toBe('17.983 pessoas, 31% delas no campo')
    expect(peopleHeadline(itabera, tEn, fEn)).toBe('17,983 people, 31% of them in the countryside')
    expect(peopleLede(itabera, t, f)).toBe(
      'Itaberá cresceu até 2000 e depois perdeu moradores. Hoje 31% da população vive na zona rural e 18% tem 60 anos ou mais.',
    )
    expect(peopleLede(ilhaComprida, t, f)).toContain('Os dados começam no censo de 2000.')
  })

  it('never claims growth before the first census: a peak there is a decline since then', () => {
    const declining = (history: { year: number; pop: number }[]) =>
      peopleLede(place({ people: { ...itabera.people!, history } }), t, f)
    expect(declining([{ year: 1970, pop: 9000 }, { year: 1991, pop: 7000 }, { year: 2022, pop: 6000 }])).toMatch(
      /^Itaberá perdeu moradores desde 1970\. /,
    )
    const late = declining([{ year: 2000, pop: 9000 }, { year: 2022, pop: 6000 }])
    expect(late).toMatch(/^Itaberá perdeu moradores desde 2000\. Os dados começam no censo de 2000\./)
    expect(late).not.toContain('cresceu')
    expect(peopleLede(place({ people: { ...itabera.people!, history: [{ year: 1970, pop: 9000 }, { year: 2022, pop: 6000 }] } }), tEn, fEn)).toMatch(
      /^Itaberá has lost residents since 1970\. /,
    )
  })

  it('has no headline without a population', () => {
    expect(peopleHeadline(place({ people: { ...itabera.people!, population: null } }), t, f)).toBeNull()
  })
})

describe('land', () => {
  it('finds the year the leading crop passed pasture, only for a crop that matters', () => {
    expect(landCrossing(itabera.land)).toEqual({ group: 'soy', year: 2006 })
    expect(landCrossing(ilhaComprida.land)).toBeNull()
    expect(landCrossing(uberlandia.land)).toBeNull()
    expect(landCrossing(null)).toBeNull()
  })

  it('reports a crossing only while the crop is still ahead, from the start of its last run above pasture', () => {
    const fellBack = { years: [1985, 2009, 2025], series: { pasture: [100, 40, 60], cane: [10, 50, 30], forest: [50, 50, 50] } }
    expect(landCrossing(fellBack)).toBeNull()
    const blip = {
      years: [1985, 2008, 2010, 2015, 2025],
      series: { pasture: [100, 40, 60, 40, 30], soy: [10, 50, 30, 50, 70], forest: [50, 50, 50, 50, 50] },
    }
    expect(landCrossing(blip)).toEqual({ group: 'soy', year: 2015 })
  })

  it('writes the headline and lede', () => {
    expect(landHeadline(itabera, t, f)).toBe('Desde 2006, há mais soja do que pasto')
    expect(landLede(itabera, t, f)).toBe('Em 1985 a pastagem cobria 53% de Itaberá. Em 2025 cobre 8%, e a soja ocupa 52%.')
    expect(landHeadline(uberlandia, t, f)).toMatch(/^Pastagem cobre \d+% de Uberlândia$/)
    expect(landHeadline(itabera, tEn, fEn)).toBe('Since 2006, there has been more soy than pasture')
  })
})

describe('production', () => {
  it('writes the headline and lede', () => {
    expect(productionHeadline(itabera, t, f)).toBe('Soja, milho e trigo lideram a colheita')
    expect(productionHeadline(itabera, tEn, fEn)).toBe('Soy, corn, and wheat lead the harvest')
    expect(productionLede(itabera, t, f)).toBe('Itaberá colheu 163.463 toneladas de soja em 2023, além de 96.400 t de milho.')
  })

  it('has no headline without crops', () => {
    const none = place({ production: { crops: [], cropsYear: null, herds: null } })
    expect(productionHeadline(none, t, f)).toBeNull()
    expect(productionLede(none, t, f)).toBeNull()
  })
})

describe('profileSections', () => {
  it('lists the chapters the data can fill', () => {
    expect(profileSections(null)).toEqual([])
    expect(profileSections(itabera)).toEqual(['pessoas', 'terra', 'producao'])
    expect(profileSections(ilhaComprida)).toEqual(['pessoas', 'terra'])
  })
})

describe('catalog parity', () => {
  it('names every crop, land group and herd in both languages', () => {
    for (const messages of [ptBR, en]) {
      const mp = messages.municipality_profile as unknown as Record<string, Record<string, string>>
      for (const key of PAM_CROP_KEYS) expect(mp.crops[key]).toEqual(expect.any(String))
      for (const key of LAND_GROUPS) expect(mp.land_groups[key]).toEqual(expect.any(String))
      for (const key of HERD_KEYS) expect(mp.herds[key]).toEqual(expect.any(String))
    }
    expect(PAM_CROP_KEYS).toHaveLength(51)
  })
})
