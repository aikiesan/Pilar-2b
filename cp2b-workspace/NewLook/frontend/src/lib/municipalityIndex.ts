/**
 * The municipality index: one compact row per public municipality, read from
 * GET /municipalities/directory (PR 5a design, section 2), with the state
 * rank on N4 and the day the page's data last changed.
 *
 * It feeds the sitemap dates (and, in PR 5b, the region and ranking pages).
 * Resolving a profile, the redirects and the search stay on
 * `municipalityDirectory` (/names), so a failure here never breaks them.
 */
import { serverGetJson } from '@/lib/serverApi'
import { PUBLIC_MAP_UFS, isPublicMapMunicipality } from '@/lib/mapScope'
import { municipalitySlug } from '@/lib/municipalitySlug'

export interface IndexEntry {
  ibge: string
  name: string
  uf: string
  slug: string
  regionCode: string | null
  regionName: string | null
  population: number | null
  /** CP2b N4, Nm³ CH₄/year; null outside the method's coverage, a served 0 stays 0. */
  n4: number | null
  /** Position in the state on N4; ties share it. Null without N4. */
  rank: { position: number; of: number } | null
  /** YYYY-MM-DD, the day the page's data last changed. */
  lastUpdated: string | null
}

export interface MunicipalityIndex {
  entries: IndexEntry[]
  updatedThrough: string | null
}

const TTL_MS = 60 * 60 * 1000
// A failed read is tried again after a minute, not on every request.
const RETRY_MS = 60 * 1000

let cache: { at: number; ttl: number; value: MunicipalityIndex | null } | null = null

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const day = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

function rankOf(v: unknown): IndexEntry['rank'] {
  const r = v as { position?: unknown; of?: unknown } | null
  const position = num(r?.position)
  const of = num(r?.of)
  return position !== null && of !== null ? { position, of } : null
}

/** Shapes the API body: public-scope rows with a 7-digit code and a name, in the API's order. */
export function indexFrom(body: unknown): MunicipalityIndex | null {
  const b = body as { data?: unknown; updated_through?: unknown } | null
  if (!b || !Array.isArray(b.data)) return null
  const entries: IndexEntry[] = []
  for (const raw of b.data as Record<string, unknown>[]) {
    const ibge = String(raw?.ibge_code ?? '')
    const name = str(raw?.name)
    if (!/^\d{7}$/.test(ibge) || !name || !isPublicMapMunicipality(ibge)) continue
    entries.push({
      ibge,
      name,
      uf: str(raw.uf) ?? '',
      slug: municipalitySlug(name, ibge),
      regionCode: raw.immediate_region_code == null ? null : String(raw.immediate_region_code),
      regionName: str(raw.immediate_region),
      population: num(raw.population),
      n4: num(raw.n4),
      rank: rankOf(raw.rank),
      lastUpdated: day(raw.last_updated),
    })
  }
  return { entries, updatedThrough: day(b.updated_through) }
}

export async function municipalityIndex(): Promise<MunicipalityIndex | null> {
  const now = Date.now()
  if (cache && now - cache.at < cache.ttl) return cache.value
  const value = indexFrom(await serverGetJson(`/municipalities/directory?uf=${PUBLIC_MAP_UFS.join(',')}`))
  cache = { at: now, ttl: value ? TTL_MS : RETRY_MS, value }
  return value
}

/** For tests: forget the cached index. */
export function resetMunicipalityIndex() {
  cache = null
}
