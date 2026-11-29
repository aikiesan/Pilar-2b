/**
 * The six questions of the municipality profile (PR 4 design, "Perguntas"),
 * answered in visible text from the page's own numbers, so search engines and
 * AI summaries can quote them. A question appears only when every number its
 * answer needs is served. No FAQPage markup: Google gives this kind of site no
 * rich result for it (spec, "Não objetivos").
 */
import { HERD_KEYS, type HerdKey, type ProfileData } from '@/lib/profileData'
import type { MunicipalityProfile } from '@/lib/municipalityProfile'
import { answerParagraph, namedCrops, neighbourNames, type TextFormatter, type Translator } from '@/lib/profileText'

export interface ProfileQuestion {
  id: 'where' | 'people' | 'borders' | 'activity' | 'size' | 'biogas'
  q: string
  a: string
}

/** Crops named in the activity answer. */
const ACTIVITY_CROPS = 3
/** Residues named in the biogas answer. */
const BIOGAS_RESIDUES = 2

const whole = (format: TextFormatter, v: number) => format.number(Math.round(v))
const lower = (s: string) => s.toLowerCase()

/** "10,6 milhões de Nm³" / "786 mil Nm³" / "10.6 million Nm³". */
export function methaneVolume(t: Translator, format: TextFormatter, value: number): string {
  const text = format.number(value, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 })
  // By the rounded figure: 999 970 is written "1 milhão" and takes "de Nm³".
  return Math.round(value / 1e5) >= 10 ? t('meta.volume_millions', { value: text }) : t('meta.volume', { value: text })
}

/**
 * What the place produces, with the question that fits the answer: "O que se
 * colhe" for crops (by tonnes, which says nothing about a city's main
 * activity), "Qual é o maior rebanho" for the herd fallback.
 */
function activityAnswer(data: ProfileData, t: Translator, format: TextFormatter): { question: string; a: string } | null {
  const crops = namedCrops(data, t).slice(0, ACTIVITY_CROPS)
  const year = data.production?.cropsYear
  if (crops.length && year != null) {
    const list = format.list(crops.map((c) => lower(c.label)))
    return {
      question: 'q_crops',
      a:
        crops.length === 1
          ? t('questions.activity.crop_one', { crop: list, year })
          : t('questions.activity.crops', { crops: list, year }),
    }
  }
  const herds = data.production?.herds
  if (!herds || herds.year == null) return null
  const top = HERD_KEYS.filter((k): k is HerdKey => (herds[k] ?? 0) > 0).sort((a, b) => herds[b]! - herds[a]!)[0]
  if (!top) return null
  return {
    question: 'q_herd',
    a: t('questions.activity.herd', { n: whole(format, herds[top]!), herd: lower(t(`herds.${top}`)), year: herds.year }),
  }
}

export function profileQuestions(args: {
  profile: MunicipalityProfile
  data: ProfileData | null
  state: string
  t: Translator
  format: TextFormatter
  locale: string
}): ProfileQuestion[] {
  const { profile: p, data, state, t, format, locale } = args
  const out: ProfileQuestion[] = []
  const add = (id: ProfileQuestion['id'], a: string | null, question = 'q') => {
    if (a) out.push({ id, q: t(`questions.${id}.${question}`, { name: p.name }), a })
  }

  if (data) {
    add('where', answerParagraph(data, state, t, format, locale, false))

    const people = data.people
    if (people?.population != null) {
      const total = (people.urban ?? 0) + (people.rural ?? 0)
      const values = { n: whole(format, people.population) }
      add(
        'people',
        people.rural != null && people.urban != null && total > 0
          ? t('questions.people.a_rural', {
              ...values,
              rural: format.number(people.rural / total, { style: 'percent', maximumFractionDigits: 0 }),
            })
          : t('questions.people.a', values),
      )
    }

    const names = neighbourNames(data.place.map, data.uf, locale)
    if (names.length) {
      const sameState = data.place.map!.neighbours.every((n) => !n.uf || n.uf === data.uf)
      const list = format.list(names)
      const inState = names.length === 1 ? 'questions.borders.a_state_one' : 'questions.borders.a_state'
      add('borders', sameState ? t(inState, { list, state }) : t('questions.borders.a', { list }))
    }

    const activity = activityAnswer(data, t, format)
    if (activity) add('activity', activity.a, activity.question)
  }

  if (p.areaKm2 !== null) {
    const area = whole(format, p.areaKm2)
    const density = data?.people?.density
    add(
      'size',
      density != null
        ? t('questions.size.a_density', { area, density: whole(format, density) })
        : t('questions.size.a', { area }),
    )
  }

  if (p.n4 !== null && p.n4 <= 0) {
    // A served 0 is a modelled result: "not today", never "Sim, 0 Nm³".
    add('biogas', t('questions.biogas.a_zero', { name: p.name }))
  } else if (p.n4 !== null) {
    const top = p.residues
      .filter((r) => (r.n4 ?? 0) > 0)
      .sort((a, b) => (b.n4 ?? 0) - (a.n4 ?? 0))
      .slice(0, BIOGAS_RESIDUES)
    const volume = methaneVolume(t, format, p.n4)
    add(
      'biogas',
      top.length
        ? t('questions.biogas.a', {
            name: p.name,
            volume,
            residues: format.list(top.map((r) => t(`energy.of.${r.key}`))),
          })
        : t('questions.biogas.a_plain', { name: p.name, volume }),
    )
  }
  return out
}
