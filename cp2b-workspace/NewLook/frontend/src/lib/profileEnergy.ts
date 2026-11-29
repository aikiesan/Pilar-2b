/**
 * The energy chapter of the municipality profile (PR 4 design, "Energia" and
 * "Calculadora"): the hook that opens it, the electricity it could make, the
 * three steps of the transition and the link to the calculator.
 *
 * The hook and the steps follow the municipality's main sector, so a city whose
 * methane is mostly urban waste is not told about straw. Electricity uses the
 * calculator's own factors, so the figure matches "Simular uma usina". The
 * calculator link names a place and an activity, never a quantity, and exists
 * only in SP: the calculator prices energy and diesel for SP.
 */
import { ASSUMPTIONS, type ActivityType } from '@/app/[locale]/calculator/calculatorEngine'
import { isSaoPaulo } from '@/lib/mapScope'
import { PROFILE_SECTORS, type MunicipalityProfile, type ProfileSector } from '@/lib/municipalityProfile'
import type { TextFormatter, Translator } from '@/lib/profileText'

const MJ_PER_GWH = 3_600_000
/** Residues the hook names. */
const HOOK_RESIDUES = 2
/** Under this share of N4 a residue is too small to name on its own. */
const NAMED_SHARE = 0.01

/** The calculator activity of each profile residue; urban residues have none. */
export const RESIDUE_ACTIVITY: Partial<Record<string, ActivityType>> = {
  sugarcane: 'sugarcane',
  soybean: 'soy',
  corn: 'corn',
  coffee: 'coffee',
  citrus: 'citrus',
  cattle: 'cattle',
  swine: 'swine',
  poultry: 'poultry',
}

/** The sector with the most accessible methane; null when none has any. */
export function mainSector(p: Pick<MunicipalityProfile, 'sectors'>): ProfileSector | null {
  let best: ProfileSector | null = null
  for (const s of PROFILE_SECTORS) {
    const v = p.sectors[s] ?? 0
    if (v > 0 && (best === null || v > (p.sectors[best] ?? 0))) best = s
  }
  return best
}

/** GWh per year a generator would make from this much methane, with the calculator's factors. */
export function electricityGwh(n4: number): number {
  return (n4 * ASSUMPTIONS.ch4LhvMjPerM3 * ASSUMPTIONS.elecEfficiency) / MJ_PER_GWH
}

/** Under this many GWh a year the figure is written "< 0,1". */
const SMALLEST_GWH = 0.1

/** "≈ 37 GWh/ano", "< 0,1 GWh/ano" for a trace, null without methane. */
export function electricityText(n4: number, t: Translator, format: TextFormatter): string | null {
  if (n4 <= 0) return null
  const gwh = electricityGwh(n4)
  if (gwh < SMALLEST_GWH) return t('energy.electricity_under')
  return t('energy.electricity_value', { value: format.number(gwh, { maximumSignificantDigits: 2 }) })
}

/**
 * The chapter's big number and the line under it: "10,6 milhões" / "de Nm³ de
 * metano…", but "786 mil" / "Nm³ de metano…" (Portuguese takes "de" only after
 * millions; same rule as methaneVolume).
 */
export function bigFigure(n4: number, t: Translator, format: TextFormatter): { value: string; caption: string } {
  const value = format.number(n4, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 })
  return { value, caption: Math.round(n4 / 1e5) >= 10 ? t('energy.big_caption') : t('energy.big_caption_plain') }
}

/** Residues with methane, largest first. */
function rankedResidues(p: Pick<MunicipalityProfile, 'residues'>) {
  return p.residues.filter((r) => (r.n4 ?? 0) > 0).sort((a, b) => (b.n4 ?? 0) - (a.n4 ?? 0))
}

/**
 * `/calculator?m=<ibge>&a=<activity>` for SP; `a` is the largest residue that
 * has a calculator activity, and is left out when none has one.
 */
export function calculatorHref(p: Pick<MunicipalityProfile, 'ibge' | 'residues'>): string | null {
  if (!isSaoPaulo(p.ibge)) return null
  const activity = rankedResidues(p)
    .map((r) => RESIDUE_ACTIVITY[r.key])
    .find((a) => a !== undefined)
  return activity ? `/calculator?m=${p.ibge}&a=${activity}` : `/calculator?m=${p.ibge}`
}

/**
 * Where the methane would come from: each residue with at least 1 % of N4,
 * largest first, then the rest together as `other` (sector null). `small`
 * marks a share under 1 %, written "< 1 %" rather than a rounded "0 %".
 */
export function methaneMix(
  p: Pick<MunicipalityProfile, 'n4' | 'residues'>,
): { key: string; sector: ProfileSector | null; n4: number; small: boolean }[] {
  if (p.n4 === null || p.n4 <= 0) return []
  const ranked = rankedResidues(p)
  const named = ranked.filter((r) => r.n4! / p.n4! >= NAMED_SHARE)
  const rest = ranked.filter((r) => r.n4! / p.n4! < NAMED_SHARE).reduce((sum, r) => sum + r.n4!, 0)
  return [
    ...named.map((r) => ({ key: r.key, sector: r.sector, n4: r.n4!, small: false })),
    ...(rest > 0 ? [{ key: 'other', sector: null, n4: rest, small: rest / p.n4 < NAMED_SHARE }] : []),
  ]
}

/**
 * The chapter's opening: eyebrow, heading and paragraph, by main sector. A
 * served N4 of 0 is a modelled result, so it gets its own opening ("nenhum
 * resíduo chega ao metano acessível"), never the "em cálculo" box.
 */
export function energyHook(
  p: MunicipalityProfile,
  t: Translator,
  format: TextFormatter,
): { eyebrow: string; heading: string; body: string } | null {
  if (p.n4 === null) return null
  const sector = mainSector(p)
  if (p.n4 <= 0 || sector === null) {
    return {
      eyebrow: t('energy.hook.zero.eyebrow'),
      heading: t('energy.hook.zero.heading', { name: p.name }),
      body: t('energy.hook.zero.body'),
    }
  }
  // Only what counts is named: the sector's residues of at least 1 % (always its largest).
  const counted = rankedResidues(p)
    .filter((r) => r.sector === sector)
    .filter((r, i) => i === 0 || r.n4! / p.n4! >= NAMED_SHARE)
  const residues = format.list(counted.slice(0, HOOK_RESIDUES).map((r) => t(`energy.of.${r.key}`)))
  const names = format.list(counted.map((r) => t(`plain_residues.${r.key}`)))
  return {
    eyebrow: t(`energy.hook.${sector}.eyebrow`),
    heading: t(`energy.hook.${sector}.heading`, { residues }),
    body: t(`energy.hook.${sector}.body`, { residues: names }),
  }
}

/** The three steps of the transition, worded for the main sector. */
export function transitionSteps(sector: ProfileSector, t: Translator): { title: string; body: string }[] {
  return [1, 2, 3].map((n) => ({
    title: t(`energy.steps.${sector}.${n}.title`),
    body: t(`energy.steps.${sector}.${n}.body`),
  }))
}
