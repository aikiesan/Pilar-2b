/**
 * The immediate-region page (PR 5b design, 5.3): the directory's figures, the
 * map as a bonus, positions that follow the data and ranking links only where
 * a ranking exists.
 */
import { render } from '@testing-library/react'
import type { IndexEntry } from '@/lib/municipalityIndex'
import { municipalityIndex } from '@/lib/municipalityIndex'
import { loadRegionMap } from '@/lib/regionMap'
import { publicUrl } from '@/lib/siteUrl'

jest.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
jest.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(' ')}` : key,
  getFormatter: async () => ({ number: (v: number) => String(v) }),
  setRequestLocale: () => undefined,
}))
jest.mock('@/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
jest.mock('@/components/ui/Breadcrumb', () => ({ __esModule: true, default: () => null }))
jest.mock('@/lib/municipalityIndex', () => ({ municipalityIndex: jest.fn() }))
jest.mock('@/lib/regionMap', () => ({ loadRegionMap: jest.fn() }))

import RegionPage, { generateMetadata } from '../page'

const row = (over: Partial<IndexEntry>): IndexEntry => ({
  ibge: '3521705',
  name: 'Itaberá',
  uf: 'SP',
  slug: 'itabera-sp',
  regionCode: '350004',
  regionName: 'Itapeva',
  population: 17983,
  n4: 10.6e6,
  rank: { position: 164, of: 645 },
  lastUpdated: '2026-11-28',
  ...over,
})
const SP = [
  row({}),
  row({ ibge: '3522406', name: 'Itapeva', slug: 'itapeva-sp', n4: 22e6, rank: { position: 35, of: 645 } }),
]
const mg = (ibge: string, name: string, slug: string) =>
  row({ ibge, name, slug, uf: 'MG', regionCode: '310060', regionName: 'Uberlândia', n4: null, rank: null })
const MG = [mg('3170206', 'Uberlândia', 'uberlandia-mg'), mg('3103504', 'Araguari', 'araguari-mg')]
const MAP = {
  region: { code: '350004', name: 'Itapeva', uf: 'SP' },
  map: {
    viewbox: '0 0 760 560',
    members: [{ ibge: '3521705', name: 'Itaberá', uf: '', d: 'M0 0L1 1Z' }],
    others: [],
    states: [],
    labels: [],
    scale: { km: 20, px: 90 },
  },
}
const index = (entries: IndexEntry[]) => ({ entries, updatedThrough: '2026-11-28' })
const params = (slug: string, locale = 'pt-BR') => ({ params: Promise.resolve({ locale, slug }) })
const page = async (slug: string) => render(await RegionPage(params(slug))).container
const hrefs = (c: HTMLElement) => [...c.querySelectorAll('a')].map((a) => a.getAttribute('href'))

beforeEach(() => {
  ;(municipalityIndex as jest.Mock).mockResolvedValue(index([...SP, ...MG]))
  ;(loadRegionMap as jest.Mock).mockResolvedValue(MAP)
})

it('renders the SP region: map, rows linking profiles and the ranking', async () => {
  const c = await page('itapeva-sp')
  expect(c.querySelector('h1')!.textContent).toContain('Itapeva')
  expect(c.querySelector('svg[role="img"]')).not.toBeNull()
  const rows = [...c.querySelectorAll('tbody tr')]
  expect(rows.map((r) => r.querySelector('a')!.getAttribute('href'))).toEqual([
    '/municipalities/itapeva-sp',
    '/municipalities/itabera-sp',
  ])
  expect(hrefs(c)).toContain('/municipalities/ranking/sp')
})

it('MG region: no position column, no ranking link, no-data cells, no methane total, rows link profiles', async () => {
  const c = await page('uberlandia-mg')
  expect(c.querySelectorAll('thead th')).toHaveLength(3)
  expect(hrefs(c).some((h) => h?.includes('/ranking/'))).toBe(false)
  expect(c.querySelectorAll('tbody td')[1].textContent).toBe('og.no_data')
  expect(c.querySelector('dl[data-region-stats]')!.textContent).toContain('og.no_data')
  expect(hrefs(c)).toEqual(expect.arrayContaining(['/municipalities/uberlandia-mg', '/municipalities/araguari-mg']))
})

it('ranked members in a state without ranking show positions as plain text', async () => {
  ;(municipalityIndex as jest.Mock).mockResolvedValue(
    index(MG.map((m, i) => ({ ...m, n4: 5 - i, rank: { position: i + 1, of: 2 } }))),
  )
  const c = await page('uberlandia-mg')
  expect(c.querySelectorAll('thead th')).toHaveLength(4)
  expect(hrefs(c).some((h) => h?.includes('/ranking/'))).toBe(false)
})

it('renders without the map when the map read fails', async () => {
  ;(loadRegionMap as jest.Mock).mockResolvedValue(null)
  const c = await page('itapeva-sp')
  expect(c.querySelector('svg[role="img"]')).toBeNull()
  expect(c.querySelectorAll('tbody tr')).toHaveLength(2)
})

it('calls notFound for an unknown slug', async () => {
  await expect(RegionPage(params('nao-existe-sp'))).rejects.toThrow('NEXT_NOT_FOUND')
})

it('throws when the index is unavailable', async () => {
  ;(municipalityIndex as jest.Mock).mockResolvedValue(null)
  await expect(RegionPage(params('itapeva-sp'))).rejects.toThrow('municipality index unavailable')
})

it('metadata: title, canonical and the en alternate', async () => {
  const meta = await generateMetadata(params('itapeva-sp'))
  expect(String(meta.title)).toContain('Itapeva')
  expect(meta.alternates?.canonical).toBe(publicUrl('/pt-BR/municipalities/region/itapeva-sp'))
  expect((meta.alternates?.languages as Record<string, string>).en).toBe(
    publicUrl('/en/municipalities/region/itapeva-sp'),
  )
})

it('JSON-LD ItemList lists the members in table order', async () => {
  const c = await page('itapeva-sp')
  const ld = JSON.parse(c.querySelector('script[type="application/ld+json"]')!.textContent!)
  const list = ld['@graph'].find((n: { '@type': string }) => n['@type'] === 'ItemList')
  expect(list.itemListElement.map((i: { url: string }) => i.url)).toEqual([
    publicUrl('/pt-BR/municipalities/itapeva-sp'),
    publicUrl('/pt-BR/municipalities/itabera-sp'),
  ])
})
