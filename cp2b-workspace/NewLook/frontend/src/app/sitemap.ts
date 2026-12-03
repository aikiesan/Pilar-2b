import type { MetadataRoute } from 'next'
import { CATALOG_SECTORS, allResidueParams } from '@/data/residueCatalog'
import { getState, ufOf } from '@/data/brazilStates'
import { MAP_ANALYSES_ENABLED, METHOD_PAGES_ENABLED } from '@/lib/featureFlags'
import { municipalityDirectory } from '@/lib/municipalityDirectory'
import { municipalityIndex } from '@/lib/municipalityIndex'
import { RANKING_UFS, rankingPath, regionPath, regionsFrom } from '@/lib/regionIndex'

const BASE_URL = 'https://cp2b.unicamp.br/pilar2b'

/** Every locale the site serves; the site pages are listed in each. */
const locales = ['en', 'pt-BR'] as const

/**
 * Sitemap policy for the place pages (municipality profiles and immediate
 * regions), kept to the pages worth a crawl (Search Console audit, 2026-12).
 *
 * - SITEMAP_MUNICIPALITY_STATES: states whose biogas potential is calculated.
 *   Minas Gerais is left out while its profiles read "Potencial de biogás em
 *   cálculo" (those pages also carry noindex, see the profile's metadata). Add
 *   'MG' here when it has N4, as RANKING_UFS does for the ranking.
 * - SITEMAP_MUNICIPALITY_LOCALES: the place pages are listed in Portuguese only.
 *   The English ones still work, are reachable through the language switch and
 *   declared through hreflang (the alternates below and on each page); they are
 *   just not pushed to crawlers, which spent half their visits on them. Add
 *   'en' to list them again.
 *
 * The site pages (home, tools, data catalogue, institutional, the rankings) are
 * not affected: they stay listed in every locale.
 */
export const SITEMAP_MUNICIPALITY_STATES: readonly string[] = ['SP']
export const SITEMAP_MUNICIPALITY_LOCALES: readonly (typeof locales)[number][] = ['pt-BR']

const inSitemapState = (uf: string) => SITEMAP_MUNICIPALITY_STATES.includes(uf)

// A profile with no date from the directory (or no directory) keeps the last
// date set by hand; never "now", which would ask for a recrawl of every page.
const PROFILE_FALLBACK_DATE = '2026-10-14'

type Route = {
  path: string
  changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly'
  priority: number
  lastModified: string
}

const publicRoutes: Route[] = [
  { path: '/',          changeFrequency: 'weekly',  priority: 1.0, lastModified: '2025-01-01' },
  { path: '/map',       changeFrequency: 'daily',   priority: 0.9, lastModified: '2025-01-01' },
  { path: '/compare',   changeFrequency: 'monthly', priority: 0.6, lastModified: '2026-10-14' },
  { path: '/calculator', changeFrequency: 'monthly', priority: 0.6, lastModified: '2026-10-14' },
  { path: '/municipalities', changeFrequency: 'monthly', priority: 0.7, lastModified: '2026-10-14' },
  { path: '/data',      changeFrequency: 'monthly', priority: 0.8, lastModified: '2026-10-14' },
  { path: '/data/legend', changeFrequency: 'monthly', priority: 0.5, lastModified: '2026-10-14' },
  { path: '/financing', changeFrequency: 'monthly', priority: 0.6, lastModified: '2026-10-19' },
  { path: '/mandate',   changeFrequency: 'monthly', priority: 0.6, lastModified: '2026-10-19' },
  ...CATALOG_SECTORS.map((sector): Route => (
    { path: `/data/${sector}`, changeFrequency: 'monthly', priority: 0.6, lastModified: '2026-10-14' }
  )),
  ...allResidueParams().map(({ sector, residue }): Route => (
    { path: `/data/${sector}/${residue}`, changeFrequency: 'monthly', priority: 0.6, lastModified: '2026-10-14' }
  )),
  // Base científica stayed public when the other method pages were held back.
  { path: '/method/science-base', changeFrequency: 'monthly', priority: 0.6, lastModified: '2026-10-14' },
  // Held back until the methodology paper is submitted (METHOD_PAGES_ENABLED).
  ...(METHOD_PAGES_ENABLED ? ['', '/fde', '/scenarios', '/validation'] : []).map((page): Route => (
    { path: `/method${page}`, changeFrequency: 'monthly', priority: page ? 0.6 : 0.7, lastModified: '2026-10-14' }
  )),
  // Each answers 404 while its flag is off.
  ...(MAP_ANALYSES_ENABLED ? [{ path: '/explore', changeFrequency: 'monthly', priority: 0.7, lastModified: '2026-11-24' } as Route] : []),
  ...(METHOD_PAGES_ENABLED ? [{ path: '/analysis', changeFrequency: 'monthly', priority: 0.6, lastModified: '2026-10-14' } as Route] : []),
  { path: '/guide',     changeFrequency: 'monthly', priority: 0.7, lastModified: '2025-01-01' },
  { path: '/cite',      changeFrequency: 'monthly', priority: 0.6, lastModified: '2025-01-01' },
  { path: '/privacy',   changeFrequency: 'yearly',  priority: 0.5, lastModified: '2025-01-01' },
  { path: '/terms',     changeFrequency: 'yearly',  priority: 0.5, lastModified: '2025-01-01' },
  { path: '/accessibility', changeFrequency: 'yearly', priority: 0.5, lastModified: '2026-10-14' },
  // Sign-in and account pages are noindex (NOT_INDEXED), so they stay out.
]

// The municipality pages come from the API, so the sitemap is rebuilt hourly
// rather than frozen at build time, when the API may not be reachable.
export const revalidate = 3600

function entry(route: Route, locale: string): MetadataRoute.Sitemap[number] {
  const suffix = route.path === '/' ? '' : route.path
  return {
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
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // The profiles come from /names, as everywhere else; the directory only
  // dates them, so its failure costs the dates, never a URL.
  const [directory, index] = await Promise.all([municipalityDirectory(), municipalityIndex()])
  const updated = new Map((index?.entries ?? []).map((e) => [e.ibge, e.lastUpdated]))

  const siteRoutes: Route[] = [
    ...publicRoutes,
    // PR 5b: the rankings exist without the index (their date falls back).
    ...RANKING_UFS.map((uf): Route => ({
      path: rankingPath(uf),
      changeFrequency: 'monthly',
      priority: 0.6,
      lastModified: index?.updatedThrough ?? PROFILE_FALLBACK_DATE,
    })),
  ]

  const placeRoutes: Route[] = [
    ...(directory ?? [])
      .filter(({ ibge }) => inSitemapState(getState(ufOf(ibge))?.sigla ?? ''))
      .map(({ slug, ibge }): Route => ({
        path: `/municipalities/${slug}`,
        changeFrequency: 'monthly',
        priority: 0.6,
        lastModified: updated.get(ibge) ?? PROFILE_FALLBACK_DATE,
      })),
    // The regions come from the index, so without it they wait for the next hour.
    ...regionsFrom(index?.entries ?? [])
      .filter((region) => inSitemapState(region.uf))
      .map((region): Route => ({
        path: regionPath(region),
        changeFrequency: 'monthly',
        priority: 0.6,
        lastModified: region.lastUpdated ?? PROFILE_FALLBACK_DATE,
      })),
  ]

  return [
    ...siteRoutes.flatMap((route) => locales.map((locale) => entry(route, locale))),
    ...placeRoutes.flatMap((route) => SITEMAP_MUNICIPALITY_LOCALES.map((locale) => entry(route, locale))),
  ]
}
