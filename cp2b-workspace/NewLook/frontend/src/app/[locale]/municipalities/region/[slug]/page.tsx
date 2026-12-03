/**
 * /municipalities/region/<slug>: an immediate region of São Paulo or Minas
 * Gerais (PR 5b design, 5.3). Its numbers, its map and its municipalities,
 * each linking to its profile.
 *
 * Every figure comes from the directory (lib/regionIndex), the source the
 * profiles and the ranking read, so they never disagree. Absent is not zero:
 * a member without N4 reads "Sem dado CP2b", and a region with none has no
 * methane total. The position column follows the data; its link to the state
 * ranking exists only where the ranking does (RANKING_UFS). The map is a
 * bonus: without it the page still renders.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server'
import { Link } from '@/navigation'
import Breadcrumb from '@/components/ui/Breadcrumb'
import { StatTile } from '@/components/municipality/ProfileVisuals'
import RegionMap from '@/components/municipality/profile/RegionMap'
import { isLocale } from '@/config/i18n'
import { getState, ufOf } from '@/data/brazilStates'
import { navCrumbs } from '@/lib/breadcrumbTrail'
import { municipalityIndex } from '@/lib/municipalityIndex'
import { hasRanking, rankingPath, regionBySlug, regionPath, regionsFrom, type Region } from '@/lib/regionIndex'
import { loadRegionMap } from '@/lib/regionMap'
import { publicUrl } from '@/lib/siteUrl'
import { NOT_INDEXED } from '@/lib/pageMetadata'

export const revalidate = 3600
// Rendered on first visit, then kept, like the profiles.
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

type Params = { params: Promise<{ locale: string; slug: string }> }

/** The region a slug names; throws without the index, so no outage page is cached. */
async function load(slug: string): Promise<Region> {
  const index = await municipalityIndex()
  if (!index) throw new Error('municipality index unavailable')
  const region = regionBySlug(regionsFrom(index.entries), slug)
  if (!region) notFound()
  return region
}

const alternates = (locale: string, path: string) => ({
  canonical: publicUrl(`/${locale}${path}`),
  languages: {
    'pt-BR': publicUrl(`/pt-BR${path}`),
    en: publicUrl(`/en${path}`),
    'x-default': publicUrl(`/pt-BR${path}`),
  },
})

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params
  if (!isLocale(locale)) return {}
  const region = await load(slug)
  const t = await getTranslations({ locale, namespace: 'region_page' })
  const title = t('meta.title', { name: region.name, uf: region.uf })
  const description = t('meta.description', { count: region.totals.count, name: region.name, uf: region.uf })
  return {
    title,
    description,
    // No member with CP2b N4 (MG today): no potential to show, so kept out of
    // the index with its links followed, until the state's potential is served.
    ...(region.totals.n4 === null ? { robots: NOT_INDEXED } : {}),
    alternates: alternates(locale, regionPath(region)),
    openGraph: { title, description, url: publicUrl(`/${locale}${regionPath(region)}`), type: 'website' },
  }
}

export default async function RegionPage({ params }: Params) {
  const { locale, slug } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  const region = await load(slug)
  const map = await loadRegionMap(region.code).catch(() => null)

  const t = await getTranslations({ locale, namespace: 'region_page' })
  const tp = await getTranslations({ locale, namespace: 'municipality_profile' })
  const tNav = await getTranslations({ locale, namespace: 'common.nav' })
  const format = await getFormatter({ locale })
  const state = getState(ufOf(region.code))
  const stateName = state?.nome ?? region.uf
  const noData = tp('og.no_data')
  const whole = (v: number) => format.number(v, { maximumFractionDigits: 0 })
  const methane = (v: number) => format.number(v, { notation: 'compact', maximumFractionDigits: 1 })
  const ordinal = new Intl.PluralRules(locale, { type: 'ordinal' })
  const rankText = (position: number, of: number) =>
    tp('energy.rank_value', {
      position: `${position}${tp(`neighbours.ordinal.${ordinal.select(position)}` as Parameters<typeof tp>[0])}`,
      of,
    })

  const { totals, members } = region
  const showRank = members.some((m) => m.rank !== null)
  const linkRank = hasRanking(region.uf)
  const heading = t('heading', { name: region.name, uf: region.uf })

  const url = publicUrl(`/${locale}${regionPath(region)}`)
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'PILAR-2b', item: publicUrl(`/${locale}`) },
          { '@type': 'ListItem', position: 2, name: tNav('municipalities'), item: publicUrl(`/${locale}/municipalities`) },
          { '@type': 'ListItem', position: 3, name: heading, item: url },
        ],
      },
      {
        '@type': 'ItemList',
        name: heading,
        numberOfItems: members.length,
        itemListElement: members.map((m, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: `${m.name} (${m.uf})`,
          url: publicUrl(`/${locale}/municipalities/${m.slug}`),
        })),
      },
    ],
  }

  return (
    <div className="bg-paper">
      <script
        type="application/ld+json"
        // Built from served values only; < is escaped so a name cannot close the tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Breadcrumb
          items={navCrumbs(regionPath(region), (key) => tNav(key), [{ label: t('breadcrumb', { name: region.name }) }])}
        />
        <header className="mt-6">
          <p className="eyebrow">{t('eyebrow', { state: stateName })}</p>
          <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl">{heading}</h1>
        </header>

        <dl data-region-stats className="mt-6 grid gap-3 sm:grid-cols-3">
          <StatTile label={t('stats.count')} value={whole(totals.count)} />
          {totals.population !== null && <StatTile label={t('stats.population')} value={whole(totals.population)} />}
          <StatTile
            label={t('stats.n4')}
            value={totals.n4 !== null ? methane(totals.n4) : noData}
            unit={totals.n4 !== null ? t('stats.n4_unit') : undefined}
            note={totals.n4 !== null && totals.n4Missing > 0 ? t('stats.n4_missing', { count: totals.n4Missing }) : undefined}
          />
        </dl>

        {map && (
          <figure className="mt-8 border border-line">
            <RegionMap
              map={map.map}
              title={t('map_title', { name: region.name, uf: region.uf })}
              scaleLabel={t('map_scale', { km: map.map.scale.km })}
            />
          </figure>
        )}

        <div className="mt-8 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="mb-3 text-left font-display text-xl text-ink">
              {t('table.caption', { name: region.name })}
            </caption>
            <thead>
              <tr className="border-b border-line-strong text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-semibold">{t('table.name')}</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">{t('table.population')}</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">{t('table.n4')}</th>
                {showRank && (
                  <th scope="col" className="py-2 text-right font-semibold">{t('table.rank', { uf: region.uf })}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.ibge} className="border-b border-line">
                  <th scope="row" className="py-2 pr-4 font-normal">
                    <Link href={`/municipalities/${m.slug}`} className="text-terra-700 underline hover:text-terra-800 dark:text-terra-300">
                      {m.name}
                    </Link>
                  </th>
                  <td className="py-2 pr-4 text-right tabular-nums">{m.population !== null ? whole(m.population) : '—'}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{m.n4 !== null ? methane(m.n4) : noData}</td>
                  {showRank && (
                    <td className="py-2 text-right tabular-nums">
                      {m.rank === null ? (
                        '—'
                      ) : linkRank ? (
                        <Link href={rankingPath(region.uf)} className="underline hover:text-terra-700">
                          {rankText(m.rank.position, m.rank.of)}
                        </Link>
                      ) : (
                        rankText(m.rank.position, m.rank.of)
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
