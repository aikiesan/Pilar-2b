/**
 * A municipality without a profile: a 404 when the API says it has none, an
 * error (so ISR keeps the last good page) when the API is only unreachable.
 */
import { generateMetadata } from '../page'
import { notFound } from 'next/navigation'
import { findMunicipality } from '@/lib/municipalityDirectory'
import { loadMunicipalityProfile, profileIsMissing } from '@/lib/municipalityProfile'

class NotFound extends Error {}

jest.mock('next-intl/server', () => ({
  getTranslations: async () => Object.assign((key: string) => key, { rich: (key: string) => key, has: () => true }),
  getFormatter: async () => ({ number: (v: number) => String(v) }),
  setRequestLocale: () => undefined,
}))
jest.mock('next/navigation', () => ({ notFound: jest.fn() }))
jest.mock('@/navigation', () => ({ Link: () => null }))
jest.mock('@/components/layout/NavLink', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/home/MunicipalitySearch', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/municipality/ShareLinks', () => ({ __esModule: true, default: () => null }))
jest.mock('@/lib/municipalityDirectory', () => ({ findMunicipality: jest.fn() }))
jest.mock('@/lib/municipalityIndex', () => ({ municipalityIndex: jest.fn(async () => null) }))
jest.mock('@/lib/municipalityProfile', () => ({
  ...jest.requireActual('@/lib/municipalityProfile'),
  loadMunicipalityProfile: jest.fn(),
  profileIsMissing: jest.fn(),
}))

const params = { params: Promise.resolve({ locale: 'pt-BR', slug: 'santo-hipolito-mg' }) }

beforeEach(() => {
  ;(notFound as unknown as jest.Mock).mockImplementation(() => {
    throw new NotFound()
  })
  ;(findMunicipality as jest.Mock).mockResolvedValue({ ibge: '3160603', name: 'Santo Hipólito', slug: 'santo-hipolito-mg' })
  ;(loadMunicipalityProfile as jest.Mock).mockResolvedValue(null)
})

it('answers 404 when the API has no such municipality', async () => {
  ;(profileIsMissing as jest.Mock).mockResolvedValue(true)
  await expect(generateMetadata(params)).rejects.toBeInstanceOf(NotFound)
  expect(profileIsMissing).toHaveBeenCalledWith('3160603')
})

it('throws, not 404, when the API is unreachable', async () => {
  ;(profileIsMissing as jest.Mock).mockResolvedValue(false)
  await expect(generateMetadata(params)).rejects.toThrow('municipality 3160603 unavailable')
  expect(notFound).not.toHaveBeenCalled()
})
