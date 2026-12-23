/**
 * What search engines read about a municipality (PR 4 design, "Title e
 * description" and "JSON-LD Dataset").
 *
 * Most searches that reach these pages ask where a place is, so the title and
 * the first sentence of the description answer that; the biogas potential comes
 * after. Every clause comes from a served number and drops when it is missing.
 * The Dataset node is the citable record of the municipality's potential: the
 * licence and the DOI are the REDU deposit's (CC BY-NC 4.0, confirmed 23/12/2026).
 */
import { getState, ufOf } from '@/data/brazilStates'
import type { MunicipalityProfile } from '@/lib/municipalityProfile'
import type { ProfileData } from '@/lib/profileData'
import { methaneVolume } from '@/lib/profileQuestions'
import { namedCrops, statePosition, type TextFormatter, type Translator } from '@/lib/profileText'

export const DATASET_LICENSE = 'https://creativecommons.org/licenses/by-nc/4.0/'
export const DATASET_DOI_URL = 'https://doi.org/10.25824/REDU/F36WP9'
/** Past this, Google cuts the snippet. */
const DESCRIPTION_MAX = 160
const DESCRIPTION_CROPS = 3

const whole = (format: TextFormatter, v: number) => format.number(Math.round(v))
const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function searchTitle(name: string, uf: string, t: Translator): string {
  return t('meta.title', { name, uf })
}

/** "Itaberá fica no sudoeste de SP, a 30 km de Itapeva. 17.983 habitantes (Censo 2022), …" */
export function searchDescription(args: {
  profile: MunicipalityProfile
  data: ProfileData | null
  uf: string
  t: Translator
  format: TextFormatter
}): string | null {
  const { profile: p, data, uf, t, format } = args
  if (!data) return null

  const compass = statePosition(data.place.inset)
  const position = compass ? t('meta.position', { compass: t(`compass.${compass}`), uf }) : t('meta.in_uf', { uf })
  const city = data.place.nearestCity
  const capital = data.place.capital
  const lead =
    city?.km != null && city.ibge !== capital?.ibge
      ? t('meta.lead', { name: p.name, position, km: whole(format, city.km), city: city.name })
      : capital?.km != null
        ? t('meta.lead_capital', { name: p.name, position, km: whole(format, capital.km) })
        : t('meta.lead_no_distance', { name: p.name, position })

  const population = data.people?.population
  const crops = namedCrops(data, t).slice(0, DESCRIPTION_CROPS)
  const people = population != null ? t('meta.people', { n: whole(format, population) }) : null
  const cropsClause = crops.length ? t('meta.crops', { crops: format.list(crops.map((c) => c.label.toLowerCase())) }) : null
  const methane = p.n4 !== null && p.n4 > 0 ? t('meta.methane', { volume: methaneVolume(t, format, p.n4) }) : null

  const build = (parts: (string | null)[]) => {
    const rest = parts.filter((x): x is string => Boolean(x))
    return rest.length ? `${lead} ${capitalised(format.list(rest))}.` : lead
  }
  // Too long: the crops go first, then the people.
  const tries = [build([people, cropsClause, methane]), build([people, methane]), build([methane])]
  return tries.find((d) => d.length <= DESCRIPTION_MAX) ?? tries[tries.length - 1]
}

/** The schema.org Dataset for the municipality's biogas potential; null without N4. */
export function datasetNode(args: {
  profile: MunicipalityProfile
  url: string
  placeId: string
  description: string
  t: Translator
}): Record<string, unknown> | null {
  const { profile: p, url, placeId, description, t } = args
  if (p.n4 === null) return null
  return {
    '@type': 'Dataset',
    '@id': `${url}#dataset`,
    name: t('dataset.name', { name: p.name, uf: getState(ufOf(p.ibge))?.sigla ?? '' }),
    description,
    url,
    creator: { '@type': 'Organization', name: t('dataset.creator'), url: 'https://cp2b.unicamp.br' },
    license: DATASET_LICENSE,
    isBasedOn: [
      // i18n-exempt: official IBGE dataset names
      { '@type': 'CreativeWork', name: 'IBGE: Censo Demográfico 2022, PAM, PPM' },
      { '@type': 'CreativeWork', name: 'MapBiomas Collection 11' },
    ],
    // The DOI resolves to a landing page, not a file, so it identifies the dataset.
    identifier: DATASET_DOI_URL,
    sameAs: DATASET_DOI_URL,
    spatialCoverage: { '@id': placeId },
    ...(p.methodVersion ? { version: p.methodVersion } : {}),
  }
}
