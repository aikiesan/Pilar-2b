/**
 * The share-image route (PR 5a design, section 4). It reads `?v=`, so it must
 * be dynamic: a static route that touches request.url fails in a production
 * build (DYNAMIC_SERVER_USAGE, a 500 for every image). The header follows the
 * mark; a missing map still draws the image.
 */
import * as route from '../route'
import { ImageResponse } from 'next/og'
import { findMunicipality } from '@/lib/municipalityDirectory'
import { loadMunicipalityProfile, profileIsMissing } from '@/lib/municipalityProfile'
import { notFound } from 'next/navigation'
import { loadProfileData } from '@/lib/profileData'
import { shareImageMark } from '@/lib/shareImage'
import { profileDataFrom } from '@/lib/profileData'
import fixture from '@/lib/__tests__/fixtures/profile-3521705.json'

jest.mock('next/og', () => ({ ImageResponse: jest.fn() }))
jest.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  getFormatter: async () => ({ number: (v: number) => String(v) }),
}))
jest.mock('@/lib/municipalityDirectory', () => ({ findMunicipality: jest.fn() }))
jest.mock('@/lib/municipalityProfile', () => ({ loadMunicipalityProfile: jest.fn(), profileIsMissing: jest.fn() }))
jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))
jest.mock('@/lib/profileData', () => ({ ...jest.requireActual('@/lib/profileData'), loadProfileData: jest.fn() }))

const image = ImageResponse as unknown as jest.Mock
const profile = { ibge: '3521705', name: 'Itaberá', n4: 10.6e6, methodVersion: 'v5.1' }

beforeEach(() => {
  image.mockReset()
  ;(findMunicipality as jest.Mock).mockResolvedValue({ ibge: '3521705', name: 'Itaberá', slug: 'itabera-sp' })
  ;(loadMunicipalityProfile as jest.Mock).mockResolvedValue(profile)
  // /profile answered with the outlines: the image drawn is the one the mark names.
  ;(loadProfileData as jest.Mock).mockResolvedValue(profileDataFrom(fixture))
})

const call = (query: string) =>
  // The handler reads only request.url; jsdom has no Request.
  route.GET({ url: `http://localhost/pt-BR/municipalities/itabera-sp/share-image${query}` } as Request, {
    params: Promise.resolve({ locale: 'pt-BR', slug: 'itabera-sp' }),
  })
const cacheControl = () => image.mock.calls[0][1].headers['Cache-Control']

it('is a dynamic route, so reading ?v= works in production', () => {
  expect((route as Record<string, unknown>).dynamic).toBe('force-dynamic')
  expect(route).not.toHaveProperty('revalidate')
  expect(route).not.toHaveProperty('generateStaticParams')
})

it('keeps the image out of search results, without touching its type or cache', async () => {
  await call(`?v=${shareImageMark(profile)}`)
  const headers = image.mock.calls[0][1].headers
  expect(headers['X-Robots-Tag']).toBe('noindex, noarchive')
  expect(headers['Cache-Control']).toBe('public, max-age=31536000, immutable')
  // ImageResponse sets Content-Type: image/png itself; nothing here overrides it.
  expect(headers).not.toHaveProperty('Content-Type')
})

it('caches a matching mark for a year', async () => {
  await call(`?v=${shareImageMark(profile)}`)
  expect(cacheControl()).toBe('public, max-age=31536000, immutable')
})

it('caches a forged or missing mark for five minutes', async () => {
  await call('?v=deadbeef')
  expect(cacheControl()).toBe('public, max-age=300')
  image.mockReset()
  await call('')
  expect(cacheControl()).toBe('public, max-age=300')
})

it('caches a matching mark for five minutes when /profile failed', async () => {
  // The image drawn without the map is not the image the mark names.
  ;(loadProfileData as jest.Mock).mockRejectedValue(new Error('timeout'))
  await call(`?v=${shareImageMark(profile)}`)
  expect(cacheControl()).toBe('public, max-age=300')
  image.mockReset()
  ;(loadProfileData as jest.Mock).mockResolvedValue(null)
  await call(`?v=${shareImageMark(profile)}`)
  expect(cacheControl()).toBe('public, max-age=300')
})

it('caches a matching mark for five minutes when the place has no map', async () => {
  // A map may arrive later under the same mark: a map-less image is never frozen.
  ;(loadProfileData as jest.Mock).mockResolvedValue({ ...profileDataFrom(fixture)!, place: { ...profileDataFrom(fixture)!.place, map: null } })
  await call(`?v=${shareImageMark(profile)}`)
  expect(image).toHaveBeenCalledTimes(1)
  expect(cacheControl()).toBe('public, max-age=300')
})

it('draws a place without a figure (MG) and caches its mark for a year', async () => {
  const mg = { ibge: '3170206', name: 'Uberlândia', n4: null, methodVersion: 'v5.1' }
  ;(findMunicipality as jest.Mock).mockResolvedValue({ ibge: '3170206', name: 'Uberlândia', slug: 'uberlandia-mg' })
  ;(loadMunicipalityProfile as jest.Mock).mockResolvedValue(mg)
  await call(`?v=${shareImageMark(mg)}`)
  expect(image).toHaveBeenCalledTimes(1)
  expect(cacheControl()).toBe('public, max-age=31536000, immutable')
})

it('still draws the image when /profile fails', async () => {
  ;(loadProfileData as jest.Mock).mockRejectedValue(new Error('down'))
  await call('')
  expect(image).toHaveBeenCalledTimes(1)
})

describe('without a profile', () => {
  beforeEach(() => {
    ;(loadMunicipalityProfile as jest.Mock).mockResolvedValue(null)
    ;(notFound as unknown as jest.Mock).mockClear()
  })

  it('answers 404 when the API has no such municipality', async () => {
    ;(profileIsMissing as jest.Mock).mockResolvedValue(true)
    await expect(call('')).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('stays an error, never a 404, when the API is down', async () => {
    ;(profileIsMissing as jest.Mock).mockResolvedValue(false)
    await expect(call('')).rejects.toThrow('municipality 3521705 unavailable')
    expect(notFound).not.toHaveBeenCalled()
  })
})
