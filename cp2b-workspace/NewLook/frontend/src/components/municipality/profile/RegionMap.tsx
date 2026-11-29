/**
 * The immediate region's map (PR 5b design, 5.3): the region's municipalities
 * over the places around them, framed on the region's envelope by the API
 * (projected, clipped, simplified and labelled there, as for LocationMap).
 * A figure, not a control: the links are in the table under it.
 */
import type { RegionMapData } from '@/lib/regionMap'

// A halo behind dark text keeps it legible over the shapes.
const HALO = { paintOrder: 'stroke', strokeWidth: 4, strokeLinejoin: 'round' } as const

export default function RegionMap({
  map,
  title,
  scaleLabel,
}: {
  map: RegionMapData['map']
  title: string
  scaleLabel: string
}) {
  const [, , width, height] = map.viewbox.split(/\s+/).map(Number)
  const w = Number.isFinite(width) ? width : 760
  const h = Number.isFinite(height) ? height : 560
  return (
    <svg viewBox={map.viewbox} role="img" aria-labelledby="region-map-title" className="block h-auto w-full bg-paper-sunken font-sans">
      <title id="region-map-title">{title}</title>
      {map.others.map((o) => (
        <path key={o.ibge} data-kind="other" d={o.d} className="fill-line stroke-paper-raised" strokeWidth={1} />
      ))}
      {map.members.map((m) => (
        <path
          key={m.ibge}
          data-kind="member"
          d={m.d}
          className="fill-terra-200 stroke-paper-raised dark:fill-terra-800"
          strokeWidth={1.5}
        />
      ))}
      {map.states.map((s, i) => (
        <path
          key={`${s.uf}-${i}`}
          data-kind="state"
          d={s.d}
          className="fill-none stroke-line-strong"
          strokeWidth={1.5}
          strokeDasharray="6 3"
        />
      ))}
      {map.labels.map((label, i) => (
        <text
          key={`${label.kind}-${i}`}
          x={label.x}
          y={label.y}
          textAnchor="middle"
          className="fill-ink stroke-paper-raised text-[13px] font-semibold"
          style={HALO}
        >
          {label.text}
        </text>
      ))}
      <g transform={`translate(${Math.round(w - 20 - map.scale.px)},${h - 20})`}>
        <line x1={0} y1={0} x2={map.scale.px} y2={0} className="stroke-ink" strokeWidth={2} />
        <text x={0} y={-8} className="fill-ink-muted text-[12px]">
          {scaleLabel}
        </text>
      </g>
    </svg>
  )
}
