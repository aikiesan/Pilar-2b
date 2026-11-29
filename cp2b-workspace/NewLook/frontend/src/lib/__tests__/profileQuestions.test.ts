/**
 * The six questions (PR 4 design, "Perguntas"): visible answers built from the
 * page's own numbers, each present only when all its numbers are.
 */
import fixture from './fixtures/profile-3521705.json'
import { profileDataFrom, type ProfileData } from '../profileData'
import { methaneVolume, profileQuestions } from '../profileQuestions'
import { ITABERA, profileLike } from '@/test/municipalityProfileFixture'
import { formatterFor, translatorFor } from '@/test/messageTranslator'

const t = translatorFor('pt-BR')
const f = formatterFor('pt-BR')
const tEn = translatorFor('en')
const fEn = formatterFor('en')
const data = profileDataFrom(fixture)!

const ask = (over: { profile?: typeof ITABERA; data?: ProfileData | null; en?: boolean } = {}) =>
  profileQuestions({
    profile: over.profile ?? ITABERA,
    data: over.data === undefined ? data : over.data,
    state: 'São Paulo',
    t: over.en ? tEn : t,
    format: over.en ? fEn : f,
    locale: over.en ? 'en' : 'pt-BR',
  })
const answer = (qs: ReturnType<typeof ask>, id: string) => qs.find((q) => q.id === id)?.a

describe('profileQuestions', () => {
  it('gives Itaberá all six, in order', () => {
    const qs = ask()
    expect(qs.map((q) => q.id)).toEqual(['where', 'people', 'borders', 'activity', 'size', 'biogas'])
    expect(qs[0].q).toBe('Onde fica Itaberá?')
  })

  it('answers where without the neighbour sentence', () => {
    const a = answer(ask(), 'where')!
    expect(a).toMatch(/^Itaberá fica no .* de São Paulo/)
    expect(a).not.toContain('Faz limite')
  })

  it('says how many live there and the rural share', () => {
    expect(answer(ask(), 'people')).toBe('17.983 pessoas no Censo 2022 (IBGE), 31% delas na zona rural.')
    expect(answer(ask({ en: true }), 'people')).toBe('17,983 people in the 2022 Census (IBGE), 31% of them in rural areas.')
  })

  it('lists every neighbour and says when all are in the state', () => {
    expect(answer(ask(), 'borders')).toBe(
      'Coronel Macedo, Itaí, Itapeva, Itaporanga, Itararé e Riversul, todos em São Paulo.',
    )
  })

  it('names an out-of-state neighbour with its UF and drops "todos em"', () => {
    const map = { ...data.place.map!, neighbours: [...data.place.map!.neighbours, { ibge: '4128500', name: 'Wenceslau Braz', uf: 'PR', d: '' }] }
    const a = answer(ask({ data: { ...data, place: { ...data.place, map } } }), 'borders')!
    expect(a).toContain('Wenceslau Braz (PR)')
    expect(a).not.toContain('todos em')
  })

  it('asks what is harvested, not the main activity, when it answers with crops', () => {
    expect(ask().find((q) => q.id === 'activity')!.q).toBe('O que se colhe em Itaberá?')
  })

  it('asks about the largest herd when it answers with a herd', () => {
    const noCrops = { ...data, production: { ...data.production!, crops: [] } }
    expect(ask({ data: noCrops }).find((q) => q.id === 'activity')!.q).toBe('Qual é o maior rebanho de Itaberá?')
  })

  it('names the leading crops by tonnes', () => {
    expect(answer(ask(), 'activity')).toBe(
      'Em toneladas colhidas, as principais lavouras são soja, milho e trigo (IBGE, PAM 2023).',
    )
  })

  it('falls back to the largest herd in head, never tonnes', () => {
    const noCrops = { ...data, production: { ...data.production!, crops: [] } }
    const a = answer(ask({ data: noCrops }), 'activity')!
    expect(a).toMatch(/cabeças/)
    expect(a).not.toMatch(/tonelada/)
    expect(a).toContain('20.700')
  })

  it('gives the size with density', () => {
    expect(answer(ask(), 'size')).toBe('1.100 km², com 16 habitantes por km² (IBGE).')
  })

  it('says the biogas potential with the main residues', () => {
    expect(answer(ask(), 'biogas')).toBe(
      'Sim. Pelo método CP2b, os resíduos de Itaberá podem render cerca de 10,6 milhões de Nm³ de metano por ano, sobretudo da soja e do milho.',
    )
  })

  it('keeps only size and biogas without /profile', () => {
    expect(ask({ data: null }).map((q) => q.id)).toEqual(['size', 'biogas'])
    expect(answer(ask({ data: null }), 'size')).toBe('1.100 km² (IBGE).')
  })

  it('answers a served N4 of 0 with "not today", never "Sim" or 0 Nm³', () => {
    const zero = profileLike({ n4: 0, residues: ITABERA.residues.map((x) => ({ ...x, n4: 0 })) })
    expect(answer(ask({ profile: zero }), 'biogas')).toBe(
      'Hoje, não. Pelo método CP2b, nenhum resíduo de Itaberá chega ao metano acessível.',
    )
  })

  it('says "também em" for a single neighbour in the state', () => {
    const map = { ...data.place.map!, neighbours: data.place.map!.neighbours.slice(0, 1) }
    expect(answer(ask({ data: { ...data, place: { ...data.place, map } } }), 'borders')).toMatch(/, também em São Paulo\.$/)
  })

  it('drops the biogas question without N4', () => {
    expect(ask({ profile: profileLike({ n4: null }) }).map((q) => q.id)).not.toContain('biogas')
  })
})

describe('methaneVolume', () => {
  it('writes millions with "de" in Portuguese', () => {
    expect(methaneVolume(t, f, 10.6e6)).toBe('10,6 milhões de Nm³')
    expect(methaneVolume(t, f, 786e3)).toBe('786 mil Nm³')
    expect(methaneVolume(tEn, fEn, 10.6e6)).toBe('10.6 million Nm³')
  })
})
