/**
 * "O que produz" (spec 3.5, mock section "producao"): the largest crops of the
 * last PAM, in tonnes, and the herds of the last PPM, in head. A crop the
 * catalogs cannot name is left out rather than shown by its code; a card with
 * nothing served is left out.
 */
import { BarList } from '@/components/municipality/ProfileVisuals'
import { HERD_KEYS, type HerdKey, type ProfileProduction } from '@/lib/profileData'
import { Chapter, Panel } from './parts'

export interface ProductionLabels {
  eyebrow: string
  cropsTitle: (year: number | null) => string
  cropsCaption: string
  tonnes: (value: string) => string
  herdsTitle: (year: number | null) => string
  herdsCaption: string
  herd: (key: HerdKey) => string
  cropsSource: string
  herdsSource: string
}

export default function ProductionSection({
  production,
  cropLabel,
  headline,
  lede,
  labels,
  fmt,
}: {
  production: ProfileProduction
  /** The crop's name, or null when the catalogs have none. */
  cropLabel: (key: string) => string | null
  headline: string | null
  lede: string | null
  labels: ProductionLabels
  fmt: (n: number) => string
}) {
  const crops = production.crops.flatMap((c) => {
    const label = cropLabel(c.key)
    return label ? [{ ...c, label }] : []
  })
  const herds = production.herds
  const herdRows = herds ? HERD_KEYS.filter((k) => herds[k] != null) : []
  const cropsTitle = labels.cropsTitle(production.cropsYear)
  return (
    <Chapter id="producao" eyebrow={labels.eyebrow} headline={headline} lede={lede}>
      <div className="grid gap-4 lg:grid-cols-[7fr_5fr] lg:items-start">
        {crops.length > 0 && (
          <Panel title={cropsTitle} caption={labels.cropsCaption} source={labels.cropsSource}>
            <BarList
              label={cropsTitle}
              rows={crops.map((c) => ({
                key: c.key,
                label: c.label,
                value: c.t,
                valueLabel: labels.tonnes(fmt(c.t)),
                barClassName: 'bg-cp2b-verde',
              }))}
            />
          </Panel>
        )}
        {herds && herdRows.length > 0 && (
          <Panel title={labels.herdsTitle(herds.year)} caption={labels.herdsCaption} source={labels.herdsSource}>
            <dl className="grid gap-2">
              {herdRows.map((k) => (
                <div key={k} className="flex items-baseline justify-between gap-3 border-b border-line pb-1 last:border-0">
                  <dt className="text-sm text-ink-muted">{labels.herd(k)}</dt>
                  <dd className="text-lg font-semibold tabular-nums text-ink">{fmt(herds[k]!)}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}
      </div>
    </Chapter>
  )
}
