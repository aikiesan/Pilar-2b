/**
 * The profile's share card (PR 5a design, section 4): og:image and
 * twitter:image carry ?v=<mark> of what the image shows, the same mark the
 * share-image route checks before it allows a year-long cache.
 */
import { generateMetadata } from '../page'
import { findMunicipality } from '@/lib/municipalityDirectory'
import { loadMunicipalityProfile, type MunicipalityProfile } from '@/lib/municipalityProfile'
import { loadProfileData } from '@/lib/profileData'
import { shareImageMark } from '@/lib/shareImage'
import { publicUrl } from '@/lib/siteUrl'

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
}))
jest.mock('@/lib/profileData', () => ({ ...jest.requireActual('@/lib/profileData'), loadProfileData: jest.fn() }))

const profile = {
  ibge: '3521705',
  name: 'Itaberá',
  immediateRegion: null,
  intermediateRegion: null,
  population: null,
  populationYear: null,
  areaKm2: null,
  areaYear: null,
  methodVersion: 'v5.1',
  n4: null,
  n3: null,
  sectors: { agricultural: null, livestock: null, urban: null, forestry: null },
  residues: [],
  envelope: null,
  upstream: null,
  rank: null,
  neighbours: null,
} as unknown as MunicipalityProfile

beforeEach(() => {
  ;(findMunicipality as jest.Mock).mockResolvedValue({ ibge: '3521705', name: 'Itaberá', slug: 'itabera-sp' })
  ;(loadMunicipalityProfile as jest.Mock).mockResolvedValue(profile)
  ;(loadProfileData as jest.Mock).mockResolvedValue(null)
})

it('points og:image and twitter:image at the share image with the content mark', async () => {
  const meta = await generateMetadata({ params: Promise.resolve({ locale: 'pt-BR', slug: 'itabera-sp' }) })
  const og = (meta.openGraph?.images as { url: string }[])[0]
  const tw = (meta.twitter?.images as { url: string }[])[0]
  expect(og.url).toBe(publicUrl(`/pt-BR/municipalities/itabera-sp/share-image?v=${shareImageMark(profile)}`))
  expect(tw.url).toBe(og.url)
  expect(og).toMatchObject({ width: 1200, height: 630 })
})
