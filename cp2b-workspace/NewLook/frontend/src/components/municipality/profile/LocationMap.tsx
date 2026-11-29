/**
 * The location map at the top of the profile, drawn exactly as the API served
 * it: PostGIS projects, clips and simplifies the shapes and places the labels
 * (PR 2), so nothing here re-projects or moves anything. A static SVG, no map
 * library: on a phone the first screen paints at once.
 *
 * Layers, bottom to top: sea, the other municipalities in the frame (lighter
 * outside the state), the neighbours (dashed outside the public scope), state
 * borders, the municipality, the capital label, the reference city's dot, the
 * labels, the scale bar; the state inset sits in the bottom-left corner.
 */
import type { ProfileInset, ProfileMap } from '@/lib/profileData'

const LABEL_CLASS: Record<ProfileMap['labels'][number]['kind'], string> = {
  self: 'fill-white text-[17px] font-bold',
  self_outside: 'fill-terra-700 stroke-paper-raised text-[17px] font-bold dark:fill-terra-300',
  member: 'fill-ink stroke-paper-raised text-[13px] font-semibold',
  neighbour: 'fill-ink stroke-paper-raised text-[13px]',
  city: 'fill-ink stroke-paper-raised text-[13px]',
  other: 'fill-ink-muted text-[11px]',
}
// A halo behind dark text keeps it legible over the shapes.
const HALO = { paintOrder: 'stroke', strokeWidth: 4, strokeLinejoin: 'round' } as const

export default function LocationMap({
  ibge,
  map,
  inset,
  uf,
  title,
  capitalLabel,
  scaleLabel,
  insetCaption,
}: {
  ibge: string
  map: ProfileMap
  inset: ProfileInset | null
  /** The municipality's state: shapes of other states are drawn lighter. */
  uf: string
  title: string
  /** "São Paulo ↗ 246 km"; null for the capital itself. */
  capitalLabel: string | null
  scaleLabel: string
  insetCaption: string | null
}) {
  const titleId = `map-title-${ibge}`
  const [, , width, height] = map.viewbox.split(/\s+/).map(Number)
  const w = Number.isFinite(width) ? width : 760
  const h = Number.isFinite(height) ? height : 560
  const dot = map.points.nearestCity
  return (
    <div className="relative">
      <svg
        viewBox={map.viewbox}
        role="img"
        aria-labelledby={titleId}
        className="block h-auto w-full bg-paper-sunken font-sans"
      >
        <title id={titleId}>{title}</title>
        {map.others.map((o) => (
          <path
            key={o.ibge}
            d={o.d}
            className={o.uf === uf ? 'fill-line stroke-paper-raised' : 'fill-paper-sunken stroke-line'}
            strokeWidth={1}
          />
        ))}
        {map.neighbours.map((n) => (
          <path
            key={n.ibge}
            d={n.d}
            className={n.inScope ? 'fill-paper-raised stroke-line-strong' : 'fill-paper stroke-line-strong'}
            strokeWidth={1}
            strokeDasharray={n.inScope ? undefined : '3 2'}
          />
        ))}
        {map.states.map((s, i) => (
          <path
            key={`${s.uf}-${i}`}
            d={s.d}
            className="fill-none stroke-line-strong"
            strokeWidth={1.5}
            strokeDasharray="6 3"
          />
        ))}
        {map.self && (
          <path d={map.self.d} className="fill-terra-600 stroke-paper-raised dark:fill-terra-500" strokeWidth={2.5} />
        )}
        {capitalLabel && (
          <text x={w - 16} y={26} textAnchor="end" className="fill-ink stroke-paper-sunken text-[13px] font-bold" style={HALO}>
            {capitalLabel}
          </text>
        )}
        {dot && <circle cx={dot[0]} cy={dot[1]} r={4} className="fill-ink stroke-paper-raised" strokeWidth={2} />}
        {map.labels.map((label, i) => (
          <text
            key={`${label.kind}-${i}`}
            x={label.x}
            y={label.y}
            textAnchor={label.kind === 'city' ? (label.anchor ?? 'start') : 'middle'}
            className={LABEL_CLASS[label.kind]}
            style={label.kind === 'self' || label.kind === 'other' ? undefined : HALO}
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
      {inset && (
        <div className="absolute bottom-0 left-0 w-[29%] border-r border-t border-line bg-paper-raised/90">
          <svg viewBox={inset.viewbox} aria-hidden="true" className="block h-auto w-full">
            {inset.state && <path d={inset.state} className="fill-paper-sunken stroke-line-strong" strokeWidth={0.8} />}
            {inset.region && <path d={inset.region} className="fill-terra-100 dark:fill-terra-900" />}
            {inset.self && <path d={inset.self} className="fill-terra-600 dark:fill-terra-400" />}
            {inset.selfPoint && inset.capitalPoint && (
              <>
                <line
                  x1={inset.selfPoint[0]}
                  y1={inset.selfPoint[1]}
                  x2={inset.capitalPoint[0]}
                  y2={inset.capitalPoint[1]}
                  className="stroke-ink"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <circle cx={inset.capitalPoint[0]} cy={inset.capitalPoint[1]} r={3} className="fill-ink" />
              </>
            )}
          </svg>
          {insetCaption && <p className="px-1.5 pb-1 text-[10px] leading-tight text-ink-muted sm:text-xs">{insetCaption}</p>}
        </div>
      )}
    </div>
  )
}
