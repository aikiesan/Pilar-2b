/**
 * What search engines read about a municipality (PR 4 design, "Title e
 * description" and "JSON-LD Dataset"): the title answers "onde fica", the
 * description is built from served numbers and fits a result snippet, and the
 * Dataset node describes the biogas potential with its licence and DOI.
 */
import fixture from './fixtures/profile-3521705.json'
import { profileDataFrom } from '../profileData'
import { DATASET_DOI_URL, DATASET_LICENSE, datasetNode, searchDescription, searchTitle } from '../profileSearch'
import { ITABERA, profileLike } from '@/test/municipalityProfileFixture'
import { formatterFor, translatorFor } from '@/test/messageTranslator'

const t = translatorFor('pt-BR')
const f = formatterFor('pt-BR')
const tEn = translatorFor('en')
const fEn = formatterFor('en')
const data = profileDataFrom(fixture)!
const describe_ = (over: Partial<Parameters<typeof searchDescription>[0]> = {}) =>
  searchDescription({ profile: ITABERA, data, uf: 'SP', t, format: f, ...over })

describe('searchTitle', () => {
  it('follows the mock', () => {
    expect(searchTitle('Itaberá', 'SP', t)).toBe('Itaberá (SP): onde fica, população e potencial de biogás · PILAR-2b')
    expect(searchTitle('Itaberá', 'SP', tEn)).toBe('Itaberá (SP): where it is, population and biogas potential · PILAR-2b')
  })
})

describe('searchDescription', () => {
  it('opens with where Itaberá is and fits a snippet', () => {
    const d = describe_()!
    expect(d.startsWith('Itaberá fica no sul de SP, a 25 km de Itapeva.')).toBe(true)
    expect(d).toContain('17.983 habitantes (Censo 2022)')
    expect(d).toContain('10,6 milhões de Nm³ de metano por ano')
    expect(d.length).toBeLessThanOrEqual(160)
  })

  it('keeps the crops when there is room', () => {
    const short = describe_({ profile: profileLike({ name: 'Ita' }), data: { ...data, name: 'Ita' } })!
    expect(short).toContain('soja')
  })

  it('drops the crops first, then the people, when too long', () => {
    const long = 'Município de Nome Muito Comprido de Exemplo'
    const d = describe_({ profile: profileLike({ name: long }), data: { ...data, name: long } })!
    expect(d.length).toBeLessThanOrEqual(160)
    expect(d).not.toContain('soja')
  })

  it('has an English template', () => {
    expect(describe_({ t: tEn, format: fEn })!.startsWith('Itaberá is in the south of SP, 25 km from Itapeva.')).toBe(true)
  })

  it('drops the methane clause without N4', () => {
    expect(describe_({ profile: profileLike({ n4: null }) })).not.toContain('metano')
  })

  it('drops the methane clause for a served N4 of 0', () => {
    expect(describe_({ profile: profileLike({ n4: 0 }) })).not.toMatch(/metano|Nm³/)
  })

  it('is null without /profile', () => {
    expect(describe_({ data: null })).toBeNull()
  })
})

describe('datasetNode', () => {
  const args = { profile: ITABERA, url: 'https://example.org/x', placeId: 'https://example.org/x#place', description: 'D', t }

  it('carries licence, DOI, creator, version and coverage', () => {
    const d = datasetNode(args)!
    expect(d['@type']).toBe('Dataset')
    expect(d['@id']).toBe('https://example.org/x#dataset')
    expect(d.name).toBe('Potencial de biogás de Itaberá (SP)')
    expect(d.license).toBe(DATASET_LICENSE)
    expect(DATASET_LICENSE).toBe('https://creativecommons.org/licenses/by-nc/4.0/')
    // The DOI is a landing page, not a file: it identifies the dataset, it is no DataDownload.
    expect(d.identifier).toBe(DATASET_DOI_URL)
    expect(d.sameAs).toBe(DATASET_DOI_URL)
    expect(d).not.toHaveProperty('distribution')
    expect(DATASET_DOI_URL).toBe('https://doi.org/10.25824/REDU/F36WP9')
    expect(d.creator).toMatchObject({ '@type': 'Organization' })
    expect(d.version).toBe('v5.1')
    expect(d.spatialCoverage).toEqual({ '@id': 'https://example.org/x#place' })
    expect(d).not.toHaveProperty('temporalCoverage')
    expect(JSON.parse(JSON.stringify(d))).toEqual(d)
  })

  it('leaves out the version when none is served', () => {
    expect(datasetNode({ ...args, profile: profileLike({ methodVersion: null }) })).not.toHaveProperty('version')
  })

  it('is null without N4', () => {
    expect(datasetNode({ ...args, profile: profileLike({ n4: null }) })).toBeNull()
  })
})
