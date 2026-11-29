/**
 * The sitemap's profile dates (PR 5a design, section 2): the day the page's data
 * last changed, from the directory; the fixed date when there is none. The list
 * of profiles still comes from /names, so the directory can never drop a URL.
 */
import sitemap from '../sitemap'
import { municipalityDirectory } from '@/lib/municipalityDirectory'
import { municipalityIndex } from '@/lib/municipalityIndex'

jest.mock('@/lib/municipalityDirectory', () => ({ municipalityDirectory: jest.fn() }))
jest.mock('@/lib/municipalityIndex', () => ({ municipalityIndex: jest.fn() }))
const directory = municipalityDirectory as jest.MockedFunction<typeof municipalityDirectory>
const index = municipalityIndex as jest.MockedFunction<typeof municipalityIndex>

const BASE = 'https://cp2b.unicamp.br/pilar2b'
const entry = (ibge: string, lastUpdated: string | null) => ({
  ibge,
  name: '',
  uf: 'SP',
  slug: '',
  regionCode: null,
  regionName: null,
  population: null,
  n4: null,
  rank: null,
  lastUpdated,
})

beforeEach(() => {
  directory.mockResolvedValue([
    { name: 'Itaberá', ibge: '3521705', slug: 'itabera-sp' },
    { name: 'Uberlândia', ibge: '3170206', slug: 'uberlandia-mg' },
  ])
})

const dateOf = (rows: Awaited<ReturnType<typeof sitemap>>, path: string) =>
  rows.filter((r) => r.url.endsWith(path)).map((r) => r.lastModified)

it('uses the directory date for a profile, in both languages', async () => {
  index.mockResolvedValue({ entries: [entry('3521705', '2026-11-28')], updatedThrough: '2026-11-28' })
  const rows = await sitemap()
  expect(dateOf(rows, '/municipalities/itabera-sp')).toEqual(['2026-11-28', '2026-11-28'])
})

it('falls back to 2026-10-14 without a date', async () => {
  index.mockResolvedValue({ entries: [entry('3521705', null)], updatedThrough: null })
  const rows = await sitemap()
  expect(dateOf(rows, '/municipalities/itabera-sp')).toEqual(['2026-10-14', '2026-10-14'])
  expect(dateOf(rows, '/municipalities/uberlandia-mg')).toEqual(['2026-10-14', '2026-10-14'])
})

it('keeps every profile when the index is unavailable', async () => {
  index.mockResolvedValue(null)
  const rows = await sitemap()
  for (const slug of ['itabera-sp', 'uberlandia-mg']) {
    expect(rows.map((r) => r.url)).toEqual(
      expect.arrayContaining([`${BASE}/en/municipalities/${slug}`, `${BASE}/pt-BR/municipalities/${slug}`]),
    )
    expect(dateOf(rows, `/municipalities/${slug}`)).toEqual(['2026-10-14', '2026-10-14'])
  }
})

it('ignores index rows the directory does not list', async () => {
  index.mockResolvedValue({ entries: [entry('3509502', '2026-11-28')], updatedThrough: '2026-11-28' })
  const rows = await sitemap()
  expect(rows.filter((r) => r.url.includes('/municipalities/')).length).toBe(4)
})
