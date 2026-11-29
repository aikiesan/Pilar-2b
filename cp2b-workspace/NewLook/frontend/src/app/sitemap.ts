import type { MetadataRoute } from 'next'
import { CATALOG_SECTORS, allResidueParams } from '@/data/residueCatalog'
import { MAP_ANALYSES_ENABLED, METHOD_PAGES_ENABLED } from '@/lib/featureFlags'
import { municipalityDirectory } from '@/lib/municipalityDirectory'
import { municipalityIndex } from '@/lib/municipalityIndex'
import { RANKING_UFS, rankingPath, regionPath, regionsFrom } from '@/lib/regionIndex'

const BASE_URL = 'https://cp2b.unicamp.br/pilar2b'

const locales = ['en', 'pt-BR'] as const

// A profile with no date from the directory (or no directory) keeps the last
// date set by hand; never "now", which would ask for a recrawl of every page.
const PROFILE_FALLBACK_DATE = '2026-10-14'

const publicRoutes = [
  { path: '/',          changeFrequency: 'weekly'  as const, priority: 1.0, lastModified: '2025-01-01' },
  { path: '/map',       changeFrequency: 'daily'   as const, priority: 0.9, lastModified: '2025-01-01' },
  { path: '/compare',   changeFrequency: 'monthly' as const, priority: 0.6, lastModified: '2026-10-14' },
  { path: '/calculator', changeFrequency: 'monthly' as const, priority: 0.6, lastModified: '2026-10-14' },
  { path: '/municipalities', changeFrequency: 'monthly' as const, priority: 0.7, lastModified: '2026-10-14' },
  { path: '/data',      changeFrequency: 'monthly' as const, priority: 0.8, lastModified: '2026-10-14' },
  { path: '/data/legend', changeFrequency: 'monthly' as const, priority: 0.5, lastModified: '2026-10-14' },
  { path: '/financing', changeFrequency: 'monthly' as const, priority: 0.6, lastModified: '2026-10-19' },
  { path: '/mandate', changeFrequency: 'monthly' as const, priority: 0.6, lastModified: '2026-10-19' },
  ...CATALOG_SECTORS.map((sector) => (
    { path: `/data/${sector}`, changeFrequency: 'monthly' as const, priority: 0.6, lastModified: '2026-10-14' }
  )),
  ...allResidueParams().map(({ sector, residue }) => (
    { path: `/data/${sector}/${residue}`, changeFrequency: 'monthly' as const, priority: 0.6, lastModified: '2026-10-14' }
  )),
  // Held back until the methodology paper is submitted (METHOD_PAGES_ENABLED).
  ...(METHOD_PAGES_ENABLED ? ['', '/fde', '/scenarios', '/validation'] : []).map((page) => (
    { path: `/method${page}`, changeFrequency: 'monthly' as const, priority: page ? 0.6 : 0.7, lastModified: '2026-10-14' }
  )),
  // Each answers 404 while its flag is off.
  ...(MAP_ANALYSES_ENABLED ? [{ path: '/explore', changeFrequency: 'monthly' as const, priority: 0.7, lastModified: '2026-11-24' }] : []),
  ...(METHOD_PAGES_ENABLED ? [{ path: '/analysis', changeFrequency: 'monthly' as const, priority: 0.6, lastModified: '2026-10-14' }] : []),
  { path: '/guide',     changeFrequency: 'monthly' as const, priority: 0.7, lastModified: '2025-01-01' },
  { path: '/cite',      changeFrequency: 'monthly' as const, priority: 0.6, lastModified: '2025-01-01' },
  { path: '/privacy',   changeFrequency: 'yearly'  as const, priority: 0.5, lastModified: '2025-01-01' },
  { path: '/terms',     changeFrequency: 'yearly'  as const, priority: 0.5, lastModified: '2025-01-01' },
  { path: '/accessibility', changeFrequency: 'yearly' as const, priority: 0.5, lastModified: '2026-10-14' },
  // Sign-in and account pages are noindex (NOT_INDEXED), so they stay out.
]

// The municipality pages come from the API, so the sitemap is rebuilt hourly
// rather than frozen at build time, when the API may not be reachable.
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = []
  // The profiles come from /names, as everywhere else; the directory only
  // dates them, so its failure costs the dates, never a URL.
  const [directory, index] = await Promise.all([municipalityDirectory(), municipalityIndex()])
  const municipalities = directory ?? []
  const updated = new Map((index?.entries ?? []).map((e) => [e.ibge, e.lastUpdated]))
  const routes = [
    ...publicRoutes,
    ...municipalities.map(({ slug, ibge }) => ({
      path: `/municipalities/${slug}`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
      lastModified: updated.get(ibge) ?? PROFILE_FALLBACK_DATE,
    })),
    // PR 5b: the rankings exist without the index (their date falls back);
    // the regions come from it, so without it they wait for the next hour.
    ...RANKING_UFS.map((uf) => ({
      path: rankingPath(uf),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
      lastModified: index?.updatedThrough ?? PROFILE_FALLBACK_DATE,
    })),
    ...regionsFrom(index?.entries ?? []).map((region) => ({
      path: regionPath(region),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
      lastModified: region.lastUpdated ?? PROFILE_FALLBACK_DATE,
    })),
  ]

  for (const route of routes) {
    const suffix = route.path === '/' ? '' : route.path
    for (const locale of locales) {
      entries.push({
        url: `${BASE_URL}/${locale}${suffix}`,
        lastModified: route.lastModified,
        changeFrequency: route.changeFrequency,
        priority: route.priority,
        alternates: {
          languages: {
            en:          `${BASE_URL}/en${suffix}`,
            'pt-BR':     `${BASE_URL}/pt-BR${suffix}`,
            // Portuguese is the platform's primary locale.
            'x-default': `${BASE_URL}/pt-BR${suffix}`,
          },
        },
      })
    }
  }

  return entries
}
