/**
 * The state ranking (PR 5b design, 5.4): the directory's rank, ties sharing a
 * number, unranked rows last, and no page at all for MG (Lucas: 404 until MG
 * has N4).
 */
import { render } from '@testing-library/react'
import type { IndexEntry } from '@/lib/municipalityIndex'
import { municipalityIndex } from '@/lib/municipalityIndex'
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

import RankingPage, { generateMetadata } from '../page'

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
const ENTRIES = [
  row({}),
  row({ ibge: '3550308', name: 'São Paulo', slug: 'sao-paulo-sp', regionCode: '350001', regionName: 'São Paulo', n4: 9e7, rank: { position: 1, of: 645 }, population: 11e6 }),
  row({ ibge: '3552007', name: 'Silveiras', slug: 'silveiras-sp', n4: 0, rank: { position: 620, of: 645 }, population: 6000 }),
  row({ ibge: '3500105', name: 'Adamantina', slug: 'adamantina-sp', n4: 0, rank: { position: 620, of: 645 }, population: 35000 }),
  row({ ibge: '3500204', name: 'Adolfo', slug: 'adolfo-sp', n4: null, rank: null }),
  row({ ibge: '3170206', name: 'Uberlândia', slug: 'uberlandia-mg', uf: 'MG', regionCode: '310060', regionName: 'Uberlândia', n4: null, rank: null }),
]
const params = (uf: string, locale = 'pt-BR') => ({ params: Promise.resolve({ locale, uf }) })
const page = async (uf: string) => render(await RankingPage(params(uf))).container
const names = (c: HTMLElement, selector: string) =>
  [...c.querySelectorAll(`${selector} tbody tr`)].map((r) => r.querySelector('th a')!.textContent)

beforeEach(() => {
  ;(municipalityIndex as jest.Mock).mockResolvedValue({ entries: ENTRIES, updatedThrough: '2026-11-28' })
})

it('sp lists ranked rows by position, ties sharing the number and ordered by population', async () => {
  const c = await page('sp')
  expect(names(c, 'table[data-ranked]')).toEqual(['São Paulo', 'Itaberá', 'Adamantina', 'Silveiras'])
  const positions = [...c.querySelectorAll('table[data-ranked] tbody tr td:first-child')].map((td) => td.textContent)
  expect(positions[2]).toBe(positions[3])
})

it('unranked rows come last, in their own table under the no-data heading', async () => {
  const c = await page('sp')
  expect(names(c, 'table[data-unranked]')).toEqual(['Adolfo'])
  expect(c.textContent).toContain('no_data_heading')
  expect(c.textContent).not.toContain('Uberlândia')
})

it('rows link to the profile and to the region page', async () => {
  const c = await page('sp')
  const hrefs = [...c.querySelectorAll('a')].map((a) => a.getAttribute('href'))
  expect(hrefs).toEqual(expect.arrayContaining(['/municipalities/itabera-sp', '/municipalities/region/itapeva-sp']))
})

it.each(['mg', 'SP', 'xx'])('%s calls notFound', async (uf) => {
  await expect(RankingPage(params(uf))).rejects.toThrow('NEXT_NOT_FOUND')
})

it('throws when the index is unavailable', async () => {
  ;(municipalityIndex as jest.Mock).mockResolvedValue(null)
  await expect(RankingPage(params('sp'))).rejects.toThrow('municipality index unavailable')
})

it('throws, never renders an empty ranking, when the index has no row for the state', async () => {
  ;(municipalityIndex as jest.Mock).mockResolvedValue({ entries: ENTRIES.filter((e) => e.uf === 'MG'), updatedThrough: null })
  await expect(RankingPage(params('sp'))).rejects.toThrow('municipality index unavailable')
})

it('metadata: title and canonical; none for mg', async () => {
  const meta = await generateMetadata(params('sp'))
  expect(String(meta.title)).toContain('meta.title')
  expect(meta.alternates?.canonical).toBe(publicUrl('/pt-BR/municipalities/ranking/sp'))
  await expect(generateMetadata(params('mg'))).rejects.toThrow('NEXT_NOT_FOUND')
})

it('JSON-LD ItemList positions count the list 1, 2, 3, even where the table shows a tie', async () => {
  // schema.org / Google read ListItem.position as the place in the list, not the
  // rank: the shared 620º lives in the visible table only (PR #70 review).
  const c = await page('sp')
  const ld = JSON.parse(c.querySelector('script[type="application/ld+json"]')!.textContent!)
  const list = ld['@graph'].find((n: { '@type': string }) => n['@type'] === 'ItemList')
  expect(list.itemListElement.map((i: { position: number }) => i.position)).toEqual([1, 2, 3, 4])
})
