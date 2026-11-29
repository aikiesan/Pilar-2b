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
  // Profile URLs only (PR 5b adds the ranking and region pages under /municipalities/).
  expect(rows.filter((r) => /\/municipalities\/[a-z-]+-(sp|mg)$/.test(r.url)).length).toBe(4)
})

// PR 5b: region pages (dated by their newest member) and the SP ranking.
const member = (ibge: string, uf: string, regionCode: string, regionName: string, lastUpdated: string | null) => ({
  ...entry(ibge, lastUpdated),
  uf,
  regionCode,
  regionName,
})

it('lists every region in both languages, dated by its newest member', async () => {
  index.mockResolvedValue({
    entries: [
      member('3521705', 'SP', '350004', 'Itapeva', '2026-11-20'),
      member('3522406', 'SP', '350004', 'Itapeva', '2026-11-28'),
      member('3170206', 'MG', '310060', 'Uberlândia', null),
    ],
    updatedThrough: '2026-11-28',
  })
  const rows = await sitemap()
  expect(dateOf(rows, '/municipalities/region/itapeva-sp')).toEqual(['2026-11-28', '2026-11-28'])
  expect(dateOf(rows, '/municipalities/region/uberlandia-mg')).toEqual(['2026-10-14', '2026-10-14'])
})

it('lists the SP ranking in both languages dated by updated_through, and never MG', async () => {
  index.mockResolvedValue({ entries: [member('3521705', 'SP', '350004', 'Itapeva', '2026-11-28')], updatedThrough: '2026-11-27' })
  const rows = await sitemap()
  expect(dateOf(rows, '/municipalities/ranking/sp')).toEqual(['2026-11-27', '2026-11-27'])
  expect(rows.some((r) => r.url.includes('/ranking/mg'))).toBe(false)
})

it('without the index: SP ranking at the fallback date, no region URLs, every profile still listed', async () => {
  index.mockResolvedValue(null)
  const rows = await sitemap()
  expect(dateOf(rows, '/municipalities/ranking/sp')).toEqual(['2026-10-14', '2026-10-14'])
  expect(rows.some((r) => r.url.includes('/municipalities/region/'))).toBe(false)
  expect(rows.filter((r) => /\/municipalities\/[a-z-]+-(sp|mg)$/.test(r.url))).toHaveLength(4)
})
