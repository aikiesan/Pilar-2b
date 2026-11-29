/**
 * "A terra" (spec 3.4, mock section "terra"): the stacked land cover, the year
 * the leading crop passed pasture marked, and three groups compared between
 * the first and last year: pasture, the leading crop group, native vegetation.
 */
import type { LandGroup, ProfileLand } from '@/lib/profileData'
import { landCrossing } from '@/lib/profileText'
import LandArea, { LAND_FILL, STACK_ORDER } from './LandArea'
import { Chapter, Panel } from './parts'

export interface LandLabels {
  eyebrow: string
  title: string
  caption: (first: number, last: number) => string
  group: (g: LandGroup) => string
  unit: string
  year: string
  source: string
}

const CROPS: LandGroup[] = ['soy', 'cane', 'crops']

export default function LandSection({
  land,
  headline,
  lede,
  labels,
  fmt,
}: {
  land: ProfileLand
  headline: string | null
  lede: string | null
  labels: LandLabels
  fmt: (n: number) => string
}) {
  const last = land.years.length - 1
  const first = land.years[0]
  const final = land.years[last]
  const crossing = landCrossing(land)
  const crop = CROPS.filter((g) => land.series[g]).sort((a, b) => land.series[b]![last] - land.series[a]![last])[0]
  const duo = (['pasture', crop, 'forest'] as (LandGroup | undefined)[]).filter(
    (g): g is LandGroup => !!g && !!land.series[g] && (land.series[g]![0] > 0 || land.series[g]![last] > 0),
  )
  const present = STACK_ORDER.filter((g) => land.series[g]?.some((v) => v > 0))
  const caption = labels.caption(first, final)
  return (
    <Chapter id="terra" eyebrow={labels.eyebrow} headline={headline} lede={lede}>
      <Panel title={labels.title} caption={caption} source={labels.source}>
        <LandArea
          land={land}
          marker={crossing?.year ?? null}
          title={labels.title}
          year={labels.year}
          unit={labels.unit}
          group={labels.group}
          fmt={fmt}
        />
        <ul aria-label={caption} className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          {present.map((g) => (
            <li key={g} className="flex items-center gap-1.5">
              <i aria-hidden="true" className="inline-block h-2.5 w-2.5" style={{ background: LAND_FILL[g] }} />
              {labels.group(g)}
            </li>
          ))}
        </ul>
        {duo.length > 0 && (
          <ul aria-label={labels.title} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
            {duo.map((g) => (
              <li key={g}>
                <span className="flex items-center gap-1.5 text-sm text-ink-muted">
                  <i aria-hidden="true" className="inline-block h-2.5 w-2.5" style={{ background: LAND_FILL[g] }} />
                  {labels.group(g)}
                </span>
                <span className="mt-0.5 block text-lg font-semibold tabular-nums text-ink">
                  {`${fmt(land.series[g]![0])} → ${fmt(land.series[g]![last])}`}{' '}
                  <span className="text-sm font-normal text-ink-muted">{labels.unit}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Chapter>
  )
}
