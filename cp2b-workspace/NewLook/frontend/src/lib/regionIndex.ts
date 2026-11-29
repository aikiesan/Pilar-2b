/**
 * Immediate regions and the state ranking, grouped from the directory index
 * (PR 5b design, section 5.2). Every figure is the directory's, so a region
 * page, the ranking and a profile can never disagree on a number or a rank.
 *
 * Absent is not zero: a region whose members have no N4 has no methane total,
 * and a population total appears only when every member has one.
 */
import type { IndexEntry, MunicipalityIndex } from './municipalityIndex'
import { municipalitySlug } from './municipalitySlug'

/** States with a ranking page. MG joins when it has N4 (Lucas, PR 5b). */
export const RANKING_UFS = ['SP'] as const

export function hasRanking(uf: string): boolean {
  return (RANKING_UFS as readonly string[]).includes(uf)
}

export interface RegionTotals {
  count: number
  population: number | null
  n4: number | null
  n4Missing: number
}

export interface Region {
  code: string
  name: string
  uf: string
  slug: string
  members: IndexEntry[]
  totals: RegionTotals
  lastUpdated: string | null
}

export const regionPath = (region: Pick<Region, 'slug'>): string => `/municipalities/region/${region.slug}`
export const rankingPath = (uf: string): string => `/municipalities/ranking/${uf.toLowerCase()}`

/** Position (ties share it), then population descending, then name; unranked last. */
export function compareRanked(a: IndexEntry, b: IndexEntry): number {
  const pa = a.rank?.position ?? Infinity
  const pb = b.rank?.position ?? Infinity
  if (pa !== pb) return pa - pb
  const qa = a.population ?? -1
  const qb = b.population ?? -1
  if (qa !== qb) return qb - qa
  return a.name.localeCompare(b.name, 'pt-BR')
}

function totalsOf(members: IndexEntry[]): RegionTotals {
  const served = members.filter((m) => m.n4 !== null)
  return {
    count: members.length,
    population: members.every((m) => m.population !== null)
      ? members.reduce((sum, m) => sum + (m.population as number), 0)
      : null,
    n4: served.length ? served.reduce((sum, m) => sum + (m.n4 as number), 0) : null,
    n4Missing: members.length - served.length,
  }
}

/** One region per immediate-region code, sorted by name; members in ranking order. */
export function regionsFrom(entries: IndexEntry[]): Region[] {
  const groups = new Map<string, IndexEntry[]>()
  for (const e of entries) {
    if (!e.regionCode || !e.regionName) continue
    groups.set(e.regionCode, [...(groups.get(e.regionCode) ?? []), e])
  }
  const regions: Region[] = []
  for (const [code, list] of groups) {
    const members = [...list].sort(compareRanked)
    const name = members[0].regionName as string
    const dates = members.map((m) => m.lastUpdated).filter((d): d is string => d !== null)
    regions.push({
      code,
      name,
      uf: members[0].uf,
      slug: municipalitySlug(name, code),
      members,
      totals: totalsOf(members),
      lastUpdated: dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null,
    })
  }
  return regions.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

export function regionBySlug(regions: Region[], slug: string): Region | undefined {
  return regions.find((r) => r.slug === slug)
}

/**
 * Where a profile links into the network (PR 5b design, 5.5): its region page
 * (from the index, the page's own source, so link and page agree) and its
 * state's ranking (only where one exists). No index: no region link.
 */
export function profileNetworkLinks(
  ibge: string,
  uf: string,
  index: MunicipalityIndex | null,
): { regionHref: string | null; rankingHref: string | null } {
  const entry = index?.entries.find((e) => e.ibge === ibge)
  const regionHref =
    entry?.regionCode && entry.regionName
      ? regionPath({ slug: municipalitySlug(entry.regionName, entry.regionCode) })
      : null
  return { regionHref, rankingHref: hasRanking(uf) ? rankingPath(uf) : null }
}
