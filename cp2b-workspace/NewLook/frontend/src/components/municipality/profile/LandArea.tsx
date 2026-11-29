/**
 * MapBiomas land cover as a stacked area, one band per group, bottom to top in
 * STACK_ORDER, with a vertical marker on the year the leading crop passed
 * pasture (when it did). The yearly hectares are also a hidden table.
 */
import type { LandGroup, ProfileLand } from '@/lib/profileData'

/** Bottom to top: native and planted cover, grazing, then crops and the built-up rest. */
export const STACK_ORDER: LandGroup[] = ['forest', 'silviculture', 'pasture', 'mosaic', 'soy', 'cane', 'crops', 'urban', 'other']

/** Fills from the approved mock; cane and urban have none there. */
export const LAND_FILL: Record<LandGroup, string> = {
  forest: '#00573A',
  silviculture: '#8DB2C0',
  pasture: '#F1B05F',
  mosaic: '#E1E7EA',
  soy: '#5CA032',
  cane: '#D9C34A',
  crops: '#B9DA8F',
  urban: '#7D8C93',
  other: '#C9D3D8',
}

const W = 760
const H = 260
const L = 8
const R = 8
const T = 22
const B = 24

export default function LandArea({
  land,
  marker,
  title,
  year,
  unit,
  group,
  fmt,
}: {
  land: ProfileLand
  /** The crossing year, or null. */
  marker: number | null
  title: string
  year: string
  unit: string
  group: (g: LandGroup) => string
  fmt: (n: number) => string
}) {
  const groups = STACK_ORDER.filter((g) => land.series[g]?.some((v) => v > 0))
  const n = land.years.length
  const totals = land.years.map((_, i) => groups.reduce((s, g) => s + land.series[g]![i], 0))
  const max = Math.max(1, ...totals)
  const x = (i: number) => (n === 1 ? W / 2 : L + (i / (n - 1)) * (W - L - R))
  const y = (v: number) => T + (1 - v / max) * (H - T - B)
  const base = land.years.map(() => 0)
  const bands = groups.map((g) => {
    const lower = [...base]
    land.series[g]!.forEach((v, i) => (base[i] += v))
    const upper = [...base]
    const top = upper.map((v, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
    const bottom = lower
      .map((v, i) => [x(i).toFixed(1), y(v).toFixed(1)])
      .reverse()
      .map(([px, py]) => `L ${px} ${py}`)
      .join(' ')
    return { g, d: `${top} ${bottom} Z` }
  })
  const markerIndex = marker === null ? -1 : land.years.indexOf(marker)
  const ticks = land.years.filter((yr, i) => i === 0 || i === n - 1 || yr % 10 === 5)
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="block h-auto w-full" data-chart="land">
        {bands.map((b) => (
          <path key={b.g} d={b.d} fill={LAND_FILL[b.g]} />
        ))}
        {markerIndex >= 0 && (
          <g data-marker="">
            <line x1={x(markerIndex)} x2={x(markerIndex)} y1={T - 4} y2={H - B} className="stroke-ink" strokeWidth={1.5} strokeDasharray="4 3" />
            <text x={x(markerIndex)} y={T - 8} textAnchor="middle" className="fill-ink text-[12px] font-semibold">
              {marker}
            </text>
          </g>
        )}
        {ticks.map((yr) => {
          const i = land.years.indexOf(yr)
          // The end years sit on the chart's edges: anchor them inwards so they are not cut.
          const anchor = n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle'
          return (
            <text key={yr} data-tick="" x={x(i)} y={H - 6} textAnchor={anchor} className="fill-ink-muted text-[11px]">
              {yr}
            </text>
          )
        })}
      </svg>
      <div className="sr-only">
        <table>
          <caption>{`${title} (${unit})`}</caption>
          <thead>
            <tr>
              <th scope="col">{year}</th>
              {groups.map((g) => (
                <th key={g} scope="col">{group(g)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {land.years.map((yr, i) => (
              <tr key={yr}>
                <th scope="row">{yr}</th>
                {groups.map((g) => (
                  <td key={g}>{fmt(land.series[g]![i])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
