/**
 * /municipalities/campinas-sp: one municipality's profile, rendered on the
 * server and kept for an hour (ISR). It answers first what a search for the
 * place asks (where it is, who lives there, what the land became, what it
 * produces: lib/profileData, from /profile), then the biogas potential.
 *
 *  1. hero: where it is, in words and on a map; figures, regions, actions
 *  1b. chapters: people, land, production — each only when served
 *  2. #energia: four tiles: N4 (headline), rank in the state, N3, main sector
 *  3. where the methane comes from: sector bar + residue bars by sector
 *  4. method levels: bars with their min–max range (N1 and N2 only while
 *     METHOD_PAGES_ENABLED is on — see MunicipalityProfile.upstream); the
 *     climate section (GHG module, folded) when the API answers
 *  5. neighbours compared, this municipality highlighted
 *  6. actions: share, cite
 *  7. notes and limitations, folded; report an error
 *
 * Every figure comes from the API (lib/municipalityProfile). Outside the CP2b
 * scope (São Paulo) the page says "sem dado CP2b" and keeps the rest. When the
 * API is down the render throws, so ISR keeps serving the last good page rather
 * than caching an outage; error.tsx covers a first visit.
 *
 * The old /municipality/3509502 address answers with a 301 here (src/proxy.ts).
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ChevronDown } from 'lucide-react'
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server'
import { Link } from '@/navigation'
import NavLink from '@/components/layout/NavLink'
import { CP2B_PAGES } from '@/config/contact'
import Breadcrumb from '@/components/ui/Breadcrumb'
import { navCrumbs } from '@/lib/breadcrumbTrail'
import MunicipalitySearch from '@/components/home/MunicipalitySearch'
import ShareLinks from '@/components/municipality/ShareLinks'
import {
  BarList,
  Card,
  LegendItem,
  LevelBars,
  RankStrip,
  StackedBar,
  StatTile,
  type LevelRow,
} from '@/components/municipality/ProfileVisuals'
import { getState, ufOf } from '@/data/brazilStates'
import { SECTOR_COLORS } from '@/data/sectorColors'
import { isLocale } from '@/config/i18n'
import { DATA_EXPORT_ENABLED, METHOD_PAGES_ENABLED } from '@/lib/featureFlags'
import { isPublicMapMunicipality } from '@/lib/mapScope'
import { findMunicipality } from '@/lib/municipalityDirectory'
import { municipalityIndex } from '@/lib/municipalityIndex'
import { profileNetworkLinks } from '@/lib/regionIndex'
import {
  loadMunicipalityProfile,
  profileIsMissing,
  PROFILE_SECTORS,
  type MunicipalityProfile,
  type ProfileSector,
  type Range,
} from '@/lib/municipalityProfile'
import { loadMunicipalityClimate } from '@/lib/municipalityClimate'
import { isIbgeCode, municipalityPath } from '@/lib/municipalitySlug'
import { catalogResidues, loadRegionSeat, mainResidue, seatName } from '@/lib/municipalityPlace'
import { loadProfileData, type HerdKey, type LandGroup } from '@/lib/profileData'
import {
  answerParagraph,
  cropName,
  fallbackAnswer,
  landHeadline,
  landLede,
  peopleHeadline,
  peopleLede,
  productionHeadline,
  productionLede,
  profileSections,
  type TextFormatter,
  type Translator,
} from '@/lib/profileText'
import PlaceHero, { type HeroFact } from '@/components/municipality/profile/PlaceHero'
import LocationMap from '@/components/municipality/profile/LocationMap'
import ChapterNav from '@/components/municipality/profile/ChapterNav'
import PeopleSection from '@/components/municipality/profile/PeopleSection'
import LandSection from '@/components/municipality/profile/LandSection'
import ProductionSection from '@/components/municipality/profile/ProductionSection'
import EnergySection, { type EnergyHookView, type EnergyPendingView } from '@/components/municipality/profile/EnergySection'
import NeighboursSection, { type NeighbourRow } from '@/components/municipality/profile/NeighboursSection'
import QuestionsSection from '@/components/municipality/profile/QuestionsSection'
import ExploreSection, { type ExploreCard } from '@/components/municipality/profile/ExploreSection'
import { ASSUMPTIONS } from '@/app/[locale]/calculator/calculatorEngine'
import { bigFigure, calculatorHref, electricityText, energyHook, mainSector as leadingSector, methaneMix, transitionSteps } from '@/lib/profileEnergy'
import { neighbourBars, neighboursEmptyText, neighboursHeadline } from '@/lib/profileNeighbours'
import { methaneVolume, profileQuestions } from '@/lib/profileQuestions'
import { shareImageMark } from '@/lib/shareImage'
import { datasetNode, searchDescription, searchTitle } from '@/lib/profileSearch'
import { residuePath } from '@/data/residueCatalog'
import { publicUrl } from '@/lib/siteUrl'
import { NOT_INDEXED } from '@/lib/pageMetadata'
import Cite from '@/components/mandate/Cite'
import { serverGetJson } from '@/lib/serverApi'
import { SOURCES_PATH, describeSource, pageSources, type DataSource, type SourceCatalog } from '@/lib/dataSources'

export const revalidate = 3600
// Rendered on first visit, then kept: 5,571 pages are not built ahead.
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

type Params = { params: Promise<{ locale: string; slug: string }> }

/**
 * The municipality a slug names. Without the list (API down) only an IBGE code
 * can be served; a slug then throws, so no outage page is cached.
 */
async function resolve(slug: string): Promise<{ ibge: string; name?: string }> {
  const entry = await findMunicipality(slug)
  if (entry === null) notFound()
  if (entry) return { ibge: entry.ibge, name: entry.name }
  if (isIbgeCode(slug)) {
    if (!isPublicMapMunicipality(slug)) notFound()
    return { ibge: slug }
  }
  throw new Error('municipality list unavailable')
}

type Formatter = Awaited<ReturnType<typeof getFormatter>>
type ProfileT = Awaited<ReturnType<typeof getTranslations<'municipality_profile'>>>


const sharePercent = (format: Formatter, share: number) =>
  format.number(share, { style: 'percent', maximumFractionDigits: share > 0 && share < 0.01 ? 1 : 0 })

/**
 * The search result's two lines: where the municipality is and how many live
 * there (for someone who searched its name), then its biogas potential, main
 * residue and rank. Every figure is served; a missing one drops its clause.
 */
function metaDescription(p: MunicipalityProfile, t: ProfileT, format: Formatter, uf: string, state: string): string {
  if (p.n4 === null) return t('meta.description_no_data', { name: p.name, uf })
  const region = seatName(p)
  const population = p.population === null ? null : format.number(p.population)
  const main = mainResidue(p)
  const parts = [
    population === null
      ? null
      : region
        ? t('meta.place', { name: p.name, region, uf, state, population })
        : t('meta.place_no_region', { name: p.name, uf, state, population }),
    main
      ? t('meta.potential', {
          volume: methaneVolume(t as unknown as Translator, format as unknown as TextFormatter, p.n4),
          share: sharePercent(format, main.share),
          residue: t(`plain_residues.${main.key}` as Parameters<ProfileT>[0]),
        })
      : null,
    p.rank ? t('meta.rank', { position: p.rank.position, of: p.rank.of, uf }) : null,
  ]
  return parts.filter(Boolean).join(' ')
}

/**
 * A missing profile is a 404 only when the API says so; a timeout or an outage
 * throws, so ISR keeps the last good page instead of caching a 404.
 */
async function noProfile(ibge: string): Promise<never> {
  if (await profileIsMissing(ibge)) notFound()
  throw new Error(`municipality ${ibge} unavailable`)
}

async function load(slug: string): Promise<MunicipalityProfile> {
  const { ibge, name } = await resolve(slug)
  const profile = await loadMunicipalityProfile(ibge, name)
  return profile ?? noProfile(ibge)
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params
  if (!isLocale(locale)) return {}
  const profile = await load(slug)
  // Same cached call as the page: the description says where the place is.
  const data = await loadProfileData(profile.ibge)
  const t = await getTranslations({ locale, namespace: 'municipality_profile' })
  const format = await getFormatter({ locale })
  const state = getState(ufOf(profile.ibge))
  const uf = state?.sigla ?? ''
  const path = municipalityPath(profile.name, profile.ibge)
  const description =
    searchDescription({ profile, data, uf, t: t as unknown as Translator, format: format as unknown as TextFormatter }) ??
    metaDescription(profile, t, format, uf, state?.nome ?? uf)
  const image = {
    // Absolute: Next adds no basePath (/pilar2b) to a URL given here.
    // ?v= marks what the image shows, so a new figure gets a new URL (lib/shareImage).
    url: publicUrl(`/${locale}${path}/share-image?v=${shareImageMark(profile)}`),
    width: 1200,
    height: 630,
    alt: t('og.alt', { name: profile.name, uf }),
  }
  const title = searchTitle(profile.name, uf, t as unknown as Translator)
  return {
    title,
    description,
    // Without CP2b N4 the page says "potencial em cálculo" (MG today): kept out
    // of the index, its links still followed. It turns indexable by itself once
    // the potential is served. The sitemap leaves these states out too.
    ...(profile.n4 === null ? { robots: NOT_INDEXED } : {}),
    alternates: {
      canonical: publicUrl(`/${locale}${path}`),
      languages: {
        'pt-BR': publicUrl(`/pt-BR${path}`),
        en: publicUrl(`/en${path}`),
        'x-default': publicUrl(`/pt-BR${path}`),
      },
    },
    openGraph: {
      title,
      description,
      url: publicUrl(`/${locale}${path}`),
      type: 'website',
      locale: locale === 'pt-BR' ? 'pt_BR' : 'en_US',
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}

export default async function MunicipalityProfilePage({ params }: Params) {
  const { locale, slug } = await params
  if (!isLocale(locale)) notFound()
  // Rendered statically (revalidate): next-intl must not read request headers.
  setRequestLocale(locale)
  const { ibge, name } = await resolve(slug)
  // The place chapters are optional: without /profile (an older API, a timeout)
  // the page keeps its hero and the biogas part, and drops what it cannot say.
  // The index only adds the region link (PR 5b): without it the chip stays text.
  const [profile, data, index] = await Promise.all([
    loadMunicipalityProfile(ibge, name),
    loadProfileData(ibge),
    municipalityIndex().catch(() => null),
  ])
  if (!profile) return noProfile(ibge)
  // Without /profile the hero still says where the place is, as the page did before.
  const seat = data ? null : await loadRegionSeat(profile)
  const t = await getTranslations({ locale, namespace: 'municipality_profile' })
  const tSectors = await getTranslations({ locale, namespace: 'common.sectors' })
  const tNav = await getTranslations({ locale, namespace: 'common.nav' })
  const tResidues = await getTranslations({ locale, namespace: 'Map.residues' })
  const tUnits = await getTranslations({ locale, namespace: 'common.units' })
  const tSources = await getTranslations({ locale, namespace: 'dataSources' })
  const format = await getFormatter({ locale })
  // Optional: without the registry the source buttons are left out.
  const catalog = await serverGetJson<SourceCatalog>(SOURCES_PATH)

  const p = profile
  const state = getState(ufOf(p.ibge))
  const uf = state?.sigla ?? ''
  const path = municipalityPath(p.name, p.ibge)
  const url = publicUrl(`/${locale}${path}`)
  const links = profileNetworkLinks(p.ibge, uf, index)
  const hasCp2b = p.n4 !== null
  // Optional: without the GHG module's answer the card is left out, never zeroed.
  const climate = hasCp2b ? await loadMunicipalityClimate(p.ibge) : null

  const volume = (v: number) => format.number(v, { maximumSignificantDigits: 3 })
  const big = (v: number) =>
    format.number(v, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 })
  /** Bar labels: "8,47 mi", "786 mil". */
  const short = (v: number) =>
    format.number(v, { notation: 'compact', compactDisplay: 'short', maximumSignificantDigits: 3 })
  const percent = (v: number) =>
    format.number(v, { style: 'percent', maximumFractionDigits: v > 0 && v < 0.01 ? 1 : 0 })
  const tons = (v: number) => `${short(v)} ${tUnits('tco2eq_year')}`

  const sectorValue = (s: ProfileSector) => p.sectors[s] ?? 0
  const sectorTotal = PROFILE_SECTORS.reduce((sum, s) => sum + sectorValue(s), 0)
  const sectorSegments = PROFILE_SECTORS.map((s) => ({ key: s, value: sectorValue(s), color: SECTOR_COLORS[s] }))
  const mainSector = sectorTotal > 0 ? [...PROFILE_SECTORS].sort((a, b) => sectorValue(b) - sectorValue(a))[0] : null
  const residues = [...p.residues].sort((a, b) => (b.n4 ?? 0) - (a.n4 ?? 0))
  const residueMax = Math.max(0, ...residues.map((r) => r.n4 ?? 0))
  const zeroResidues = residues.filter((r) => !r.n4)
  const residueName = (key: string) => tResidues(key as Parameters<typeof tResidues>[0])
  const perCapita = hasCp2b && p.population ? p.n4! / p.population : null
  // "Top x %" is said only when it flatters no one: the upper half of the state.
  const topShare = p.rank ? Math.max(1, Math.ceil((p.rank.position / p.rank.of) * 100)) : null

  const levels: LevelRow[] = []
  const addLevel = (key: 'n1' | 'n2' | 'n3' | 'n4', value: number | null, range: Range | null) => {
    if (value === null) return
    levels.push({
      key,
      label: t(`scenarios.${key}_label`),
      body: t(`scenarios.${key}_body`),
      value,
      valueLabel: short(value),
      range,
      rangeLabel: range ? t('scenarios.range_short', { min: short(range.min), max: short(range.max) }) : undefined,
    })
  }
  if (hasCp2b) {
    if (METHOD_PAGES_ENABLED && p.upstream) {
      addLevel('n1', p.upstream.n1?.value ?? null, p.upstream.n1?.range ?? null)
      addLevel('n2', p.upstream.n2?.value ?? null, p.upstream.n2?.range ?? null)
    }
    addLevel('n3', p.n3, p.envelope?.n3 ?? null)
    addLevel('n4', p.n4, p.envelope?.n4 ?? null)
  }


  const cite = (sources: DataSource[]) => (
    <Cite sources={sources} describe={(s) => describeSource(s, tSources, (kind) => tSources(`kinds.${kind}`), format)} />
  )
  const potentialSources = [
    ...pageSources(catalog, 'municipio_potencial'),
    ...(perCapita !== null ? pageSources(catalog, 'municipio_populacao') : []),
  ]
  const regionSources = p.intermediateRegion || p.immediateRegion ? pageSources(catalog, 'municipio_regioes') : []

  // ----- The place: hero and chapters (from /profile; each part only when served) -----
  // The text builders take a plain translator: their keys are composed from data.
  const tx = t as unknown as Translator
  const fx = format as unknown as TextFormatter
  const stateName = state?.nome ?? uf
  const whole = (v: number) => format.number(Math.round(v))
  const people = data?.people ?? null
  const population = people?.population ?? p.population
  const facts: HeroFact[] = []
  if (population !== null) {
    facts.push({
      label: t('hero.population'),
      value: format.number(population),
      note:
        people?.population != null
          ? t('hero.population_note', { year: 2022 })
          : p.populationYear
            ? t('hero.ibge_note', { year: p.populationYear })
            : undefined,
    })
  }
  if (p.areaKm2 !== null) {
    facts.push({
      label: t('hero.area'),
      value: t('hero.area_value', { value: whole(p.areaKm2) }),
      note: p.areaYear ? t('hero.ibge_note', { year: p.areaYear }) : undefined,
    })
  }
  if (people?.density != null) {
    facts.push({
      label: t('hero.density'),
      value: t('hero.density_value', { value: whole(people.density) }),
      note: people.stateDensity != null ? t('hero.density_note', { uf, value: whole(people.stateDensity) }) : undefined,
    })
  }
  const chips = [
    ...(p.intermediateRegion ? [{ label: t('hero.region_intermediate'), value: p.intermediateRegion }] : []),
    ...(p.immediateRegion
      ? [{ label: t('hero.region_immediate'), value: p.immediateRegion, href: links.regionHref ?? undefined }]
      : []),
    { label: t('ibge_code'), value: p.ibge },
  ]
  const placeMap = data?.place.map ?? null
  const capital = data?.place.capital ?? null
  const mapNode =
    data && placeMap ? (
      <LocationMap
        ibge={p.ibge}
        map={placeMap}
        inset={data.place.inset}
        uf={uf}
        title={t('hero.map_title', { name: p.name })}
        capitalLabel={capital?.km != null ? t('hero.map_capital', { name: capital.name, km: whole(capital.km) }) : null}
        scaleLabel={t('hero.map_scale', { km: placeMap.scale.km })}
        insetCaption={
          data.place.inset && data.regions.immediate ? t('hero.map_inset', { region: data.regions.immediate }) : null
        }
      />
    ) : null
  const chapters = profileSections(data)
  const pct = (share: number) => format.number(share, { style: 'percent', maximumFractionDigits: 0 })
  const compact = (v: number) =>
    format.number(v, { notation: 'compact', compactDisplay: 'short', maximumSignificantDigits: 3 })
  const cropLabel = (key: string) => cropName(key, tx)


  // Catalog pages for the two largest residues, then the rest of the site.
  const residueLinks = residues
    .filter((r) => (r.n4 ?? 0) > 0)
    .slice(0, 2)
    .map((r) => ({ key: r.key, pages: catalogResidues(r.key) }))
    .filter((r) => r.pages.length > 0)

  // ----- The page's second half: energy, neighbours, questions, explore -----
  const ordinal = new Intl.PluralRules(locale, { type: 'ordinal' })
  const rankText = (position: number) =>
    `${position}${t(`neighbours.ordinal.${ordinal.select(position)}` as Parameters<typeof t>[0])}`
  const hookText = hasCp2b ? energyHook(p, tx, fx) : null
  const calcHref = hasCp2b ? calculatorHref(p) : null
  const electricity = hasCp2b ? electricityText(p.n4!, tx, fx) : null
  const figure = hasCp2b ? bigFigure(p.n4!, tx, fx) : null
  const energyHookView: EnergyHookView | null = hookText
    ? {
        ...hookText,
        big: figure!.value,
        bigCaption: figure!.caption,
        stats: [
          ...(p.rank
            ? [
                {
                  label: t('energy.rank_label'),
                  value: t('energy.rank_value', { position: rankText(p.rank.position), of: p.rank.of }),
                  href: links.rankingHref ?? undefined,
                },
              ]
            : []),
          ...(electricity ? [{ label: t('energy.electricity_label'), value: electricity }] : []),
        ],
        mixLabel: t('energy.mix_label'),
        mix: methaneMix(p).map((m) => ({
          key: m.key,
          label: m.sector ? residueName(m.key) : t('energy.mix_other'),
          value: m.n4,
          share: m.small ? t('energy.under_one') : percent(m.n4 / p.n4!),
          color: m.sector ? SECTOR_COLORS[m.sector] : '#93A3AB',
        })),
        note: t('energy.factors_note', {
          lhv: format.number(ASSUMPTIONS.ch4LhvMjPerM3),
          eff: percent(ASSUMPTIONS.elecEfficiency),
        }),
        simulate: calcHref ? { href: calcHref, label: t('energy.simulate', { name: p.name }) } : null,
        how: METHOD_PAGES_ENABLED ? { href: '/method', label: t('energy.how') } : null,
      }
    : null
  const energyPending: EnergyPendingView | null = energyHookView
    ? null
    : {
        title: t('energy.pending_title', { state: stateName }),
        body: t('energy.pending_body', { name: p.name }),
        link: METHOD_PAGES_ENABLED ? { href: '/method', label: t('energy.method_link') } : null,
      }
  const sector = leadingSector(p)
  const energySteps = energyHookView && sector ? transitionSteps(sector, tx) : []

  const bars = neighbourBars(p)
  const neighbourRows: NeighbourRow[] = bars.map((b) => ({
    ibge: b.ibge,
    name: b.name,
    href: b.self ? null : municipalityPath(b.name, b.ibge),
    n4: b.n4,
    valueLabel: short(b.n4),
    self: b.self,
    uf: ufOf(b.ibge) !== ufOf(p.ibge) ? (getState(ufOf(b.ibge))?.sigla ?? null) : null,
  }))

  const questions = profileQuestions({ profile: p, data, state: stateName, t: tx, format: fx, locale })

  const exploreCards: ExploreCard[] = [
    {
      key: 'map',
      href: `/map?m=${p.ibge}`,
      title: t('explore.map_title'),
      body: t('explore.map_body', { name: p.name }),
      cta: t('explore.map_cta'),
    },
    ...residueLinks.map((r) => ({
      key: `residue-${r.key}`,
      href: residuePath(r.pages[0]),
      title: r.pages[0].name[locale],
      body: t('explore.residue_body', { residue: t(`plain_residues.${r.key}` as Parameters<typeof t>[0]) }),
      cta: t('explore.residue_cta'),
    })),
    {
      key: 'compare',
      href: `/compare?ids=${p.ibge}`,
      title: t('explore.compare_title'),
      body: t('explore.compare_body', { name: p.name }),
      cta: t('explore.compare_cta'),
    },
    {
      key: 'calculator',
      href: calcHref ?? '/calculator',
      title: t('explore.calculator_title'),
      body: calcHref ? t('explore.calculator_body', { name: p.name }) : t('explore.calculator_body_plain'),
      cta: t('explore.calculator_cta'),
    },
  ]
  const sourcesLine = p.methodVersion
    ? t('sources_line', { version: p.methodVersion })
    : t('sources_line_no_version')
  const biogasAnswer = questions.find((q) => q.id === 'biogas')?.a ?? null
  const dataset = biogasAnswer
    ? datasetNode({ profile: p, url, placeId: `${url}#place`, description: biogasAnswer, t: tx })
    : null

  const chapterKey = { pessoas: 'people', terra: 'land', producao: 'production' } as const
  const chapterItems = [
    { id: 'onde-fica', label: t('chapters.where') },
    ...chapters.map((id) => ({ id, label: t(`chapters.${chapterKey[id]}`) })),
    { id: 'energia', label: t('chapters.energy') },
    { id: 'vizinhos', label: t('chapters.neighbours') },
    ...(questions.length ? [{ id: 'perguntas', label: t('chapters.questions') }] : []),
    { id: 'explorar', label: t('chapters.explore') },
  ]

  const homeUrl = publicUrl(`/${locale}`)
  const indexUrl = publicUrl(`/${locale}/municipalities`)
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'PILAR-2b', item: homeUrl },
          { '@type': 'ListItem', position: 2, name: tNav('municipalities'), item: indexUrl },
          { '@type': 'ListItem', position: 3, name: `${p.name} (${uf})`, item: url },
        ],
      },
      {
        '@type': 'Place',
        '@id': `${url}#place`,
        name: `${p.name} (${uf})`,
        url,
        ...(p.centroid
          ? { geo: { '@type': 'GeoCoordinates', latitude: p.centroid.lat, longitude: p.centroid.lng } }
          : {}),
        containedInPlace: {
          '@type': 'AdministrativeArea',
          name: state?.nome ?? uf,
          containedInPlace: { '@type': 'Country', name: locale === 'en' ? 'Brazil' : 'Brasil' },
        },
        identifier: { '@type': 'PropertyValue', propertyID: 'IBGE', value: p.ibge },
      },
      ...(dataset ? [dataset] : []),
    ],
  }
  const today = format.dateTime(new Date(), { dateStyle: 'long' })
  const linkClass = 'font-medium text-terra-800 underline underline-offset-4 hover:text-terra-900 dark:text-terra-300'

  return (
    <div className="bg-paper">
      <script
        type="application/ld+json"
        // Built from served values only; < is escaped so a name cannot close the tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      {/* 1. Where it is */}
      <PlaceHero
        breadcrumb={<Breadcrumb items={navCrumbs('/municipalities/' + slug, (key) => tNav(key), [{ label: p.name }])} />}
        eyebrow={t('eyebrow', { state: stateName })}
        heading={t('hero.heading', { name: p.name, uf })}
        answer={
          data
            ? answerParagraph(data, stateName, tx, fx, locale)
            : fallbackAnswer(profile.name, stateName, profile.immediateRegion, seat, tx, fx)
        }
        facts={facts}
        chips={chips}
        actions={{
          mapHref: `/map?m=${p.ibge}`,
          mapLabel: t('hero.open_map'),
          compareHref: '#vizinhos',
          compareLabel: t('hero.compare'),
        }}
        search={
          <>
            {regionSources.length > 0 && (
              <p className="mb-2 flex flex-wrap items-center text-xs text-ink-muted">
                {tSources('label', { count: regionSources.length })}
                {cite(regionSources)}
              </p>
            )}
            <details className="group w-full max-w-sm">
              <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-terra-800 underline underline-offset-4 dark:text-terra-300">
                {t('switch')}
              </summary>
              <div className="mt-2">
                <MunicipalitySearch />
              </div>
            </details>
          </>
        }
        map={mapNode}
        mapCaption={mapNode ? t('hero.map_source') : null}
      />
      <ChapterNav label={t('chapters.label')} items={chapterItems} />

      {/* 1b. The place, chapter by chapter */}
      {data && people && chapters.includes('pessoas') && (
        <PeopleSection
          people={people}
          headline={peopleHeadline(data, tx, fx)}
          lede={peopleLede(data, tx, fx)}
          fmt={whole}
          pct={pct}
          short={compact}
          labels={{
            eyebrow: t('people.eyebrow'),
            pyramidTitle: t('people.pyramid_title'),
            pyramidCaption: t('people.pyramid_caption'),
            age: t('people.age'),
            men: t('people.men'),
            women: t('people.women'),
            historyTitle: t('people.history_title'),
            historyCaption: (first, last) => t('people.history_caption', { first, last }),
            year: t('people.year'),
            population: t('people.population'),
            splitTitle: t('people.split_title'),
            splitCaption: t('people.split_caption'),
            town: t('people.town'),
            countryside: t('people.countryside'),
            economyTitle: t('people.economy'),
            gdpNote: (year) => (year ? t('people.gdp_note', { year }) : t('people.gdp_note_no_year')),
            gdpValue: (value) => t('people.gdp_value', { value: whole(value) }),
            source: t('people.source'),
            censusSource: t('people.census_source'),
            censusesSource: t('people.censuses_source'),
            gdpSource: t('people.gdp_source'),
          }}
        />
      )}
      {data?.land && chapters.includes('terra') && (
        <LandSection
          land={data.land}
          headline={landHeadline(data, tx, fx)}
          lede={landLede(data, tx, fx)}
          fmt={whole}
          labels={{
            eyebrow: t('land.eyebrow'),
            title: t('land.title'),
            caption: (first, last) => t('land.caption', { first, last }),
            group: (g: LandGroup) => t(`land_groups.${g}`),
            unit: t('land.unit'),
            year: t('land.year'),
            source: t('land.source'),
          }}
        />
      )}
      {data?.production && chapters.includes('producao') && (
        <ProductionSection
          production={data.production}
          cropLabel={cropLabel}
          headline={productionHeadline(data, tx, fx)}
          lede={productionLede(data, tx, fx)}
          fmt={whole}
          labels={{
            eyebrow: t('production.eyebrow'),
            cropsTitle: (year) => (year ? t('production.crops_title', { year }) : t('production.crops_title_no_year')),
            cropsCaption: t('production.crops_caption'),
            tonnes: (value) => t('production.tonnes', { value }),
            herdsTitle: (year) => (year ? t('production.herds_title', { year }) : t('production.herds_title_no_year')),
            herdsCaption: t('production.herds_caption'),
            herd: (k: HerdKey) => t(`herds.${k}`),
            cropsSource: t('production.crops_source'),
            herdsSource: t('production.herds_source'),
          }}
        />
      )}

      {/* 6. Energy: the hook, then the biogas panels and the three steps */}
      <EnergySection hook={energyHookView} pending={energyPending} steps={energySteps}>
        {hasCp2b && (
        <section aria-label={t('lede_label')}>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              emphasis
              label={t('kpi.n4_label')}
              value={big(p.n4!)}
              unit={t('kpi.unit_year')}
              note={
                perCapita !== null
                  ? t('per_capita', { value: volume(perCapita) })
                  : t('kpi.per_day', { value: volume(p.n4! / 365) })
              }
            />
            <StatTile
              label={t('kpi.rank_label')}
              value={p.rank ? t('kpi.rank_value', { position: p.rank.position }) : '—'}
              unit={p.rank ? t('kpi.rank_of', { of: p.rank.of, state: state?.nome ?? uf }) : undefined}
              note={topShare !== null && topShare <= 50 ? t('top_share', { share: topShare }) : undefined}
            >
              {p.rank && <RankStrip position={p.rank.position} of={p.rank.of} />}
              {p.rank && links.rankingHref && (
                <Link href={links.rankingHref} className="mt-2 inline-block text-sm text-terra-700 underline hover:text-terra-800 dark:text-terra-300">
                  {t('kpi.rank_link', { state: state?.nome ?? uf })}
                </Link>
              )}
            </StatTile>
            <StatTile
              label={t('kpi.n3_label')}
              value={p.n3 === null ? '—' : big(p.n3)}
              unit={t('kpi.unit_year')}
              note={p.n3 ? t('kpi.n3_kept', { percent: percent(p.n4! / p.n3) }) : undefined}
            />
            <StatTile
              label={t('kpi.sector_label')}
              value={mainSector ? tSectors(mainSector) : '—'}
              unit={mainSector ? t('kpi.sector_share', { percent: percent(sectorValue(mainSector) / sectorTotal) }) : undefined}
            >
              <StackedBar height="h-2" segments={sectorSegments} />
            </StatTile>
          </dl>
          {potentialSources.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center text-xs text-ink-muted">
              {tSources('label', { count: potentialSources.length })}
              {cite(potentialSources)}
            </p>
          )}
        </section>
        )}

        {hasCp2b && (
          <div className="grid gap-5 lg:grid-cols-5">
            {/* 3. Where the methane comes from */}
            <Card id="composicao" className="lg:col-span-3" title={t('composition.heading')} caption={t('composition.caption')}>
              {sectorTotal > 0 ? (
                <>
                  <StackedBar segments={sectorSegments} />
                  <div className="mt-5 space-y-4">
                    {PROFILE_SECTORS.filter((s) => sectorValue(s) > 0).map((s) => (
                      <div key={s}>
                        <h3 className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line pb-1">
                          <LegendItem color={SECTOR_COLORS[s]} label={tSectors(s)} />
                          <span className="text-sm tabular-nums text-ink-muted">
                            {short(sectorValue(s))} · {percent(sectorValue(s) / sectorTotal)}
                          </span>
                        </h3>
                        <BarList
                          scale={residueMax}
                          rows={residues
                            .filter((r) => r.sector === s && (r.n4 ?? 0) > 0)
                            .map((r) => ({
                              key: r.key,
                              label: residueName(r.key),
                              value: r.n4 ?? 0,
                              valueLabel: short(r.n4 ?? 0),
                              color: SECTOR_COLORS[s],
                            }))}
                        />
                      </div>
                    ))}
                  </div>
                  {zeroResidues.length > 0 && (
                    <p className="mt-4 text-xs text-ink-muted">
                      {t('composition.zero', { list: format.list(zeroResidues.map((r) => residueName(r.key))) })}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-ink-muted">{t('sectors.empty')}</p>
              )}
            </Card>

            <div className="grid content-start gap-5 lg:col-span-2">
              {/* 4. Method levels */}
              <Card id="niveis" title={t('scenarios.heading')} caption={t('scenarios.caption')}>
                <LevelBars rows={levels} />
                {!METHOD_PAGES_ENABLED && <p className="mt-4 text-xs text-ink-muted">{t('scenarios.held')}</p>}
              </Card>
            </div>
          </div>
        )}

        {/* 4b. Climate (GHG module), folded: closed, it still shows the net figure. */}
        {climate && (
          <details id="clima" className="group scroll-mt-24 border border-line bg-paper-raised">
            <summary className="flex min-h-[48px] cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-ink sm:px-5">
              <h2 className="text-lg">{t('climate.heading')}</h2>
              <span className="flex items-center gap-2 text-sm">
                <span className="text-ink-muted">{t('climate.net')}</span>
                <span className="font-semibold tabular-nums">{tons(climate.netT)}</span>
                <ChevronDown aria-hidden="true" className="h-4 w-4 text-ink-muted transition-transform group-open:rotate-180" />
              </span>
            </summary>
            <div className="border-t border-line px-4 py-4 sm:px-5">
              <p className="max-w-3xl text-sm text-ink-muted">{t('climate.caption')}</p>
              <div className="mt-4 grid gap-6 md:grid-cols-2">
                <dl className="space-y-1 text-sm">
                  {[
                    { label: t('climate.methane'), value: climate.methaneT, sign: '+' },
                    { label: t('climate.fossil'), value: climate.fossilT, sign: '+' },
                    { label: t('climate.project'), value: climate.projectT, sign: '−' },
                  ].map(({ label, value, sign }) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-ink-muted">{label}</dt>
                      <dd className="whitespace-nowrap tabular-nums text-ink">{sign} {tons(value)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-line pt-1">
                    <dt className="font-semibold text-ink">{t('climate.net')}</dt>
                    <dd className="whitespace-nowrap font-semibold tabular-nums text-ink">{tons(climate.netT)}</dd>
                  </div>
                </dl>
                {climate.residues.length > 1 && (
                  <div>
                    <h3 className="mb-2 text-sm text-ink-muted">{t('climate.by_residue')}</h3>
                    <BarList
                      rows={climate.residues.map((r) => ({
                        key: r.key,
                        label: residueName(r.key),
                        value: Math.max(0, r.netT),
                        valueLabel: short(r.netT),
                        barClassName: 'bg-dusk-600 dark:bg-dusk-400',
                      }))}
                    />
                  </div>
                )}
              </div>
              <p className="mt-4 text-xs text-ink-muted">
                {t('climate.note', { gwp: climate.gwpVersion ?? '—' })}
                {climate.unverified && ` ${t('climate.unverified')}`}
              </p>
              <p className="mt-2 text-sm">
                <Link href="/calculator" className={linkClass}>{t('climate.more')}</Link>
              </p>
            </div>
          </details>
        )}

      </EnergySection>

      {/* 7. Neighbours, with share and cite */}
      <NeighboursSection
        eyebrow={t('neighbours.eyebrow')}
        headline={neighboursHeadline(p, bars, tx, locale)}
        lede={t('neighbours.lede', { name: p.name })}
        title={t('neighbours.heading')}
        caption={t('neighbours.caption', { name: p.name })}
        thisLabel={t('neighbours.this')}
        emptyText={neighboursEmptyText(p, tx)}
        rows={neighbourRows}
        aside={
          <>
            <Card id="compartilhar" title={t('share.heading')}>
              <ShareLinks url={url} text={t('share.text', { name: p.name, uf })} />
            </Card>
            <Card id="dados" title={t('data.cite_label')}>
              <p className="break-words border-l-2 border-line-strong pl-3 text-xs text-ink">
                {t('data.citation', { name: p.name, uf, url, date: today })}
              </p>
              <p className="mt-3 text-sm">
                <Link href="/cite" className={linkClass}>{t('data.cite_more')}</Link>
              </p>
              {!DATA_EXPORT_ENABLED && <p className="mt-3 text-xs text-ink-muted">{t('data.downloads_paused')}</p>}
            </Card>
          </>
        }
      />

      {/* 8. Questions, answered in visible text */}
      <QuestionsSection
        eyebrow={t('questions.eyebrow')}
        heading={t('questions.heading', { name: p.name })}
        lede={t('questions.lede')}
        items={questions}
      />

      {/* 9. Explore */}
      <ExploreSection
        eyebrow={t('explore.eyebrow')}
        heading={t('explore.heading')}
        lede={t('explore.lede')}
        cards={exploreCards}
      />

      {/* 10. Notes and sources */}
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6 lg:px-8">
        <details id="notas" className="group border border-line bg-paper-raised">
          <summary className="flex min-h-[48px] cursor-pointer items-center justify-between gap-4 px-4 text-ink sm:px-5">
            <span className="text-lg">{t('notes.heading')}</span>
            <span className="text-sm text-ink-muted group-open:hidden">{t('notes.open')}</span>
          </summary>
          <div className="border-t border-line px-4 py-4 sm:px-5">
            <ul className="max-w-3xl list-disc space-y-2 pl-5 text-sm text-ink-muted">
              {(t.raw('notes.items') as string[]).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-ink">
              {t('notes.report_body')}{' '}
              <NavLink href={CP2B_PAGES.contact} className={linkClass}>{t('notes.report')}</NavLink>
            </p>
          </div>
        </details>
        <p className="text-xs text-ink-muted">{sourcesLine}</p>
      </div>
    </div>
  )
}
