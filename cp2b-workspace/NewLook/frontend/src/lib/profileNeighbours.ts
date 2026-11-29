/**
 * The neighbours chapter (PR 4 design, "Vizinhos"). The bars compare methane,
 * so they hold only places that have a profile page and an N4 figure: a
 * neighbour across a border the site does not cover (Itaberá's PR neighbours)
 * is named on the map and in the questions, never shown as an empty bar. A
 * served 0 is a modelled result and keeps its bar, for neighbours as for the place.
 */
import { isPublicMapMunicipality } from '@/lib/mapScope'
import type { MunicipalityProfile } from '@/lib/municipalityProfile'
import type { Translator } from '@/lib/profileText'

export interface NeighbourBar {
  ibge: string
  name: string
  n4: number
  self: boolean
}

/** In-scope neighbours with an N4 figure (0 included), plus the place itself, largest first. */
export function neighbourBars(p: Pick<MunicipalityProfile, 'ibge' | 'name' | 'n4' | 'neighbours'>): NeighbourBar[] {
  const bars: NeighbourBar[] = (p.neighbours ?? [])
    .filter((n) => isPublicMapMunicipality(n.ibge) && n.n4 !== null)
    .map((n) => ({ ibge: n.ibge, name: n.name, n4: n.n4!, self: false }))
  if (p.n4 !== null) bars.push({ ibge: p.ibge, name: p.name, n4: p.n4, self: true })
  return bars.sort((a, b) => b.n4 - a.n4)
}

/** "Itaberá é o 3º entre os 7 da vizinhança", or a plain heading when there is no ranking. */
export function neighboursHeadline(
  p: Pick<MunicipalityProfile, 'name'>,
  bars: NeighbourBar[],
  t: Translator,
  locale: string,
): string {
  const index = bars.findIndex((b) => b.self)
  if (index < 0 || bars.length < 2) return t('neighbours.headline_plain', { name: p.name })
  const position = index + 1
  const suffix = t(`neighbours.ordinal.${new Intl.PluralRules(locale, { type: 'ordinal' }).select(position)}`)
  return t('neighbours.headline', { name: p.name, position: `${position}${suffix}`, count: bars.length })
}

/**
 * The line shown when no neighbour has a bar: a failed load (neighbours not
 * served) must not read as "no neighbour has potential", which was never checked.
 */
export function neighboursEmptyText(p: Pick<MunicipalityProfile, 'name' | 'neighbours'>, t: Translator): string {
  return p.neighbours === null
    ? t('neighbours.unavailable', { name: p.name })
    : t('neighbours.empty', { name: p.name })
}
