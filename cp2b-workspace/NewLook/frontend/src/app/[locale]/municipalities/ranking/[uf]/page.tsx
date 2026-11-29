/**
 * /municipalities/ranking/<uf>: a state's municipalities ordered by CP2b N4
 * methane (PR 5b design, 5.4). Only states in RANKING_UFS have one: MG answers
 * 404 until it has N4 (Lucas, PR 5b).
 *
 * The positions are the directory's, the rule the profile's "164º de 645"
 * uses: ties share the number and are ordered by population, then name.
 * Municipalities without N4 follow in their own table, without a position, so
 * every profile of the state is linked from here.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server'
import { Link } from '@/navigation'
import Breadcrumb from '@/components/ui/Breadcrumb'
import { isLocale } from '@/config/i18n'
import { BRAZIL_STATES } from '@/data/brazilStates'
import { navCrumbs } from '@/lib/breadcrumbTrail'
import { municipalityIndex, type IndexEntry } from '@/lib/municipalityIndex'
import { compareRanked, hasRanking, rankingPath, regionPath, regionsFrom } from '@/lib/regionIndex'
import { publicUrl } from '@/lib/siteUrl'

export const revalidate = 3600
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

type Params = { params: Promise<{ locale: string; uf: string }> }

/** The state's sigla, or notFound: lowercase only, and only a state with a ranking. */
function sigla(param: string): string {
  const uf = param.toUpperCase()
  if (param !== uf.toLowerCase() || !hasRanking(uf)) notFound()
  return uf
}

async function load(uf: string): Promise<IndexEntry[]> {
  const index = await municipalityIndex()
  if (!index) throw new Error('municipality index unavailable')
  const rows = index.entries.filter((e) => e.uf === uf).sort(compareRanked)
  // A state with a ranking always has municipalities: none means a degraded
  // directory, and an empty table must never be cached as if it were real.
  if (!rows.length) throw new Error('municipality index unavailable')
  return rows
}

const stateName = (uf: string) => BRAZIL_STATES.find((s) => s.sigla === uf)?.nome ?? uf

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, uf: param } = await params
  if (!isLocale(locale)) return {}
  const uf = sigla(param)
  const t = await getTranslations({ locale, namespace: 'ranking_page' })
  const title = t('meta.title', { state: stateName(uf) })
  const description = t('meta.description', { state: stateName(uf), uf })
  const path = rankingPath(uf)
  return {
    title,
    description,
    alternates: {
      canonical: publicUrl(`/${locale}${path}`),
      languages: {
        'pt-BR': publicUrl(`/pt-BR${path}`),
        en: publicUrl(`/en${path}`),
        'x-default': publicUrl(`/pt-BR${path}`),
      },
    },
    openGraph: { title, description, url: publicUrl(`/${locale}${path}`), type: 'website' },
  }
}

export default async function RankingPage({ params }: Params) {
  const { locale, uf: param } = await params
  if (!isLocale(locale)) notFound()
  const uf = sigla(param)
  setRequestLocale(locale)
  const rows = await load(uf)

  const t = await getTranslations({ locale, namespace: 'ranking_page' })
  const tp = await getTranslations({ locale, namespace: 'municipality_profile' })
  const tNav = await getTranslations({ locale, namespace: 'common.nav' })
  const format = await getFormatter({ locale })
  const whole = (v: number) => format.number(v, { maximumFractionDigits: 0 })
  const methane = (v: number) => format.number(v, { notation: 'compact', maximumFractionDigits: 1 })
  const ordinal = new Intl.PluralRules(locale, { type: 'ordinal' })
  const position = (p: number) => `${p}${tp(`neighbours.ordinal.${ordinal.select(p)}` as Parameters<typeof tp>[0])}`

  const regionSlugs = new Map(regionsFrom(rows).map((r) => [r.code, r]))
  const ranked = rows.filter((r) => r.rank !== null)
  const unranked = rows.filter((r) => r.rank === null)
  const heading = t('heading', { state: stateName(uf) })
  const path = rankingPath(uf)

  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'PILAR-2b', item: publicUrl(`/${locale}`) },
          { '@type': 'ListItem', position: 2, name: tNav('municipalities'), item: publicUrl(`/${locale}/municipalities`) },
          { '@type': 'ListItem', position: 3, name: heading, item: publicUrl(`/${locale}${path}`) },
        ],
      },
      {
        '@type': 'ItemList',
        name: heading,
        itemListOrder: 'https://schema.org/ItemListOrderDescending',
        numberOfItems: ranked.length,
        // The table's positions, so tied municipalities share one here too.
        itemListElement: ranked.map((m) => ({
          '@type': 'ListItem',
          position: (m.rank as { position: number }).position,
          name: `${m.name} (${m.uf})`,
          url: publicUrl(`/${locale}/municipalities/${m.slug}`),
        })),
      },
    ],
  }

  const cells = (m: IndexEntry) => {
    const region = m.regionCode ? regionSlugs.get(m.regionCode) : undefined
    return (
      <>
        <th scope="row" className="py-2 pr-4 font-normal">
          <Link href={`/municipalities/${m.slug}`} className="text-terra-700 underline hover:text-terra-800 dark:text-terra-300">
            {m.name}
          </Link>
        </th>
        <td className="py-2 pr-4">
          {region ? (
            <Link href={regionPath(region)} className="underline hover:text-terra-700">
              {region.name}
            </Link>
          ) : (
            '—'
          )}
        </td>
        <td className="py-2 pr-4 text-right tabular-nums">{m.n4 !== null ? methane(m.n4) : tp('og.no_data')}</td>
        <td className="py-2 text-right tabular-nums">{m.population !== null ? whole(m.population) : '—'}</td>
      </>
    )
  }
  const head = (withPosition: boolean) => (
    <thead>
      <tr className="border-b border-line-strong text-ink-muted">
        {withPosition && <th scope="col" className="py-2 pr-4 font-semibold">{t('table.position')}</th>}
        <th scope="col" className="py-2 pr-4 font-semibold">{t('table.name')}</th>
        <th scope="col" className="py-2 pr-4 font-semibold">{t('table.region')}</th>
        <th scope="col" className="py-2 pr-4 text-right font-semibold">{t('table.n4')}</th>
        <th scope="col" className="py-2 text-right font-semibold">{t('table.population')}</th>
      </tr>
    </thead>
  )

  return (
    <div className="bg-paper">
      <script
        type="application/ld+json"
        // Built from served values only; < is escaped so a name cannot close the tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Breadcrumb items={navCrumbs(path, (key) => tNav(key), [{ label: t('breadcrumb', { uf }) }])} />
        <header className="mt-6 max-w-3xl">
          <p className="eyebrow">{t('eyebrow')}</p>
          <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl">{heading}</h1>
          <p className="mt-3 text-ink-muted">{t('lede', { count: ranked.length, state: stateName(uf) })}</p>
        </header>

        <div className="mt-8 overflow-x-auto">
          <table data-ranked className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">{heading}</caption>
            {head(true)}
            <tbody>
              {ranked.map((m) => (
                <tr key={m.ibge} className="border-b border-line">
                  <td className="py-2 pr-4 tabular-nums">{position((m.rank as { position: number }).position)}</td>
                  {cells(m)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {unranked.length > 0 && (
          <section className="mt-10">
            <h2 className="font-display text-xl text-ink">{t('no_data_heading')}</h2>
            <p className="mt-1 text-sm text-ink-muted">{t('no_data_lede', { count: unranked.length })}</p>
            <div className="mt-4 overflow-x-auto">
              <table data-unranked className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">{t('no_data_heading')}</caption>
                {head(false)}
                <tbody>
                  {unranked.map((m) => (
                    <tr key={m.ibge} className="border-b border-line">
                      {cells(m)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
