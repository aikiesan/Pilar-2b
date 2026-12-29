'use client'

/**
 * Both sources over time, as two lines (MapBiomas blue, PAM orange), with the
 * observed ÷ declared ratio under them on a log scale centred on 1. One axis
 * per chart, never two. Preliminary years are hidden unless the view asks for
 * them; then they are hollow points on a grey band. Values are drawn as the
 * API sends them; the axis top is rounded-none up for drawing only.
 */
import { useTranslations } from 'next-intl'
import type { Point, PointFlag, RatioPoint, TimeseriesResponse } from '../api/types'
import { SOURCE_COLOR } from '../lib/classes'
import { useMonitorFormat } from './useMonitorFormat'

type FlagNote = Exclude<PointFlag, 'ok'>
/** The SIDRA symbols, in the order they are named. `no_record` is not one: it has its own note. */
const FLAG_ORDER: readonly FlagNote[] = ['zero', 'not_available', 'not_applicable', 'suppressed']

const niceTop = (v: number) => {
  if (v <= 0) return 1
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(m => m * p).find(m => m >= v) ?? 10 * p
}

/**
 * The line through consecutive years only: a year without a value breaks it, so nothing is drawn
 * across the gap. A run of one year is left to its point marker.
 */
export function linePath<P extends { year: number; value: number }>(
  pts: P[],
  x: (year: number) => number,
  y: (value: number) => number
): string {
  const runs: P[][] = []
  pts.forEach((p, i) => {
    if (i > 0 && p.year === pts[i - 1].year + 1) runs[runs.length - 1].push(p)
    else runs.push([p])
  })
  return runs
    .filter(run => run.length > 1)
    .map(run => `M${run.map(p => `${x(p.year)},${y(p.value)}`).join('L')}`)
    .join('')
}

/** A year label is about 26 px wide at 11 px: labels closer than this overlap. */
const MIN_TICK_PX = 34

/**
 * The years to label on an axis from `first` to `last`, `pxPerYear` apart: every 1, 2, 5, 10 or 20
 * years, the first step that keeps labels MIN_TICK_PX apart, on round years, and always the last
 * year. A round year too close to the last one gives way to it.
 */
export function yearTicks(first: number, last: number, pxPerYear: number): number[] {
  if (last <= first) return [first]
  const step = [1, 2, 5, 10, 20].find(s => s * pxPerYear >= MIN_TICK_PX) ?? 50
  const ticks: number[] = []
  for (let y = Math.ceil(first / step) * step; y <= last; y += step) ticks.push(y)
  if (ticks[ticks.length - 1] !== last) {
    if (ticks.length > 0 && (last - ticks[ticks.length - 1]) * pxPerYear < MIN_TICK_PX) ticks.pop()
    ticks.push(last)
  }
  return ticks
}

export default function SeriesChart({
  data,
  preliminaryYears,
  showPreliminary,
  compact,
}: {
  data: TimeseriesResponse
  preliminaryYears: number[]
  showPreliminary: boolean
  compact: boolean
}) {
  const t = useTranslations('monitor')
  const f = useMonitorFormat()
  const keep = (p: { year: number }) => showPreliminary || !preliminaryYears.includes(p.year)
  const lines = data.series
    .filter(s => s.points.length > 0)
    .map(s => ({ s, pts: s.points.filter(keep).filter((p): p is Point & { value: number } => p.value !== null) }))
    .filter(l => l.pts.length > 0)
  // bbp's SIDRA flags, as served: a year with a flag other than `ok` is named under the chart, so a
  // gap in a line reads as "suppressed" or "not available" rather than as a missing request.
  const flagged = new Map<FlagNote, number[]>()
  data.series.forEach(s =>
    s.points.filter(keep).forEach(p => {
      if (p.flag === null || p.flag === 'ok') return
      const years = flagged.get(p.flag) ?? []
      if (!years.includes(p.year)) years.push(p.year)
      flagged.set(p.flag, years)
    })
  )
  const flagNote = (flag: FlagNote) =>
    t(`chart.flags.${flag}`, { years: (flagged.get(flag) as number[]).sort((a, b) => a - b).join(', ') })
  const sidraNotes = FLAG_ORDER.filter(flag => flagged.has(flag)).map(flagNote)

  const flagLines = (
    <>
      {sidraNotes.length > 0 && (
        <p className='text-[0.8125rem] text-ink-muted'>
          {t('chart.flags.lead')} {sidraNotes.join('; ')}
        </p>
      )}
      {flagged.has('no_record') && <p className='text-[0.8125rem] text-ink-muted'>{flagNote('no_record')}</p>}
    </>
  )
  if (lines.length === 0) {
    // Nothing to draw, but the flags still say why (every year suppressed, say).
    return (
      <div className='flex flex-col gap-1'>
        <p className='text-sm text-ink-muted'>{t('chart.empty')}</p>
        {flagLines}
      </div>
    )
  }
  const ratio = (data.ratio?.points ?? []).filter(keep).filter((p): p is RatioPoint & { value: number } => p.value !== null && p.value > 0)
  const years = [...new Set(lines.flatMap(l => l.pts.map(p => p.year)))].sort((a, b) => a - b)
  const top = niceTop(Math.max(...lines.flatMap(l => l.pts.map(p => p.value))))
  const W = compact ? 320 : 860
  const H = compact ? 150 : 300
  const L = compact ? 44 : 64
  const R = W - (compact ? 16 : 140)
  const T = 16
  const B = H - 24
  // One year axis for both charts, spaced by time: a year missing from one source sits at its own
  // place (never off the axis), and a gap reads as a gap.
  const first = Math.min(years[0], ...ratio.map(p => p.year))
  const last = Math.max(years[years.length - 1], ...ratio.map(p => p.year))
  const X = (y: number) => (last === first ? (L + R) / 2 : L + ((y - first) * (R - L)) / (last - first))
  const Y = (v: number) => B - (v / top) * (B - T)
  const sourceName = (source: 'mapbiomas' | 'pam') => t(`series.${source}`)
  const aria = t('chart.aria', {
    metric: t(`metrics.${data.metric}`),
    sources: lines.map(l => sourceName(l.s.source)).join(', '),
    from: years[0],
    to: years[years.length - 1],
  })

  const RH = compact ? 80 : 120
  // The log axis spans 0.25–4 and widens when a value falls outside: nothing is clipped to the edge.
  const lo = Math.log(Math.min(0.25, ...ratio.map(p => p.value)))
  const hi = Math.log(Math.max(4, ...ratio.map(p => p.value)))
  const RY = (v: number) => RH - 8 - ((Math.log(v) - lo) / (hi - lo)) * (RH - 16)

  return (
    <figure className='m-0 flex flex-col gap-2'>
      <svg viewBox={`0 0 ${W} ${H}`} role='img' aria-label={aria} className='block h-auto w-full'>
        {[0, 0.5, 1].map(k => (
          <g key={k}>
            <line x1={L} x2={R} y1={Y(top * k)} y2={Y(top * k)} stroke='rgb(var(--line))' />
            <text x={L - 6} y={Y(top * k) + 4} fontSize='11' fill='rgb(var(--ink-muted))' textAnchor='end'>
              {f.short(top * k, data.unit)}
            </text>
          </g>
        ))}
        {yearTicks(first, last, last === first ? 0 : (R - L) / (last - first)).map(y => (
          <text key={y} x={X(y)} y={B + 16} fontSize='11' fill='rgb(var(--ink-muted))' textAnchor='middle'>
            {y}
          </text>
        ))}
        {years
          .filter(y => preliminaryYears.includes(y))
          .map(y => (
            <rect key={`p${y}`} x={X(y) - 12} y={T} width={24} height={B - T} fill='rgb(var(--paper-sunken))' />
          ))}
        {lines.map(({ s, pts }) => {
          const color = SOURCE_COLOR[s.source]
          const last = pts[pts.length - 1]
          return (
            <g key={s.source}>
              <path d={linePath(pts, X, Y)} fill='none' stroke={color} strokeWidth={2} strokeLinejoin='round' />
              {pts.map(p => (
                <circle key={p.year} cx={X(p.year)} cy={Y(p.value)} r={3} fill={p.preliminary ? 'rgb(var(--paper))' : color} stroke={color} strokeWidth={2} />
              ))}
              {!compact && (
                <text x={R + 12} y={Y(last.value) + 4} fontSize='13' fontWeight='700' fill='rgb(var(--ink))'>
                  {sourceName(s.source)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {compact && (
        <p className='text-[0.8125rem]'>
          {lines.map(({ s }) => (
            <span key={s.source} className='mr-3 inline-flex items-center gap-1'>
              <span aria-hidden='true' className='inline-block h-2.5 w-2.5' style={{ background: SOURCE_COLOR[s.source] }} />
              {sourceName(s.source)}
            </span>
          ))}
          <span className='text-ink-muted'>{t('chart.in_unit', { unit: t(`units.${data.unit}`) })}</span>
        </p>
      )}
      {flagLines}
      {ratio.length > 0 && (
        <>
          <p className='text-[0.8125rem]'>
            <strong>{t('chart.ratio_title')}</strong> <span className='text-ink-muted'>{t('chart.ratio_note')}</span>
          </p>
          <svg viewBox={`0 0 ${W} ${RH}`} role='img' aria-label={t('chart.ratio_aria')} className='block h-auto w-full'>
            {[0.25, 0.5, 1, 2, 4].map(v => (
              <g key={v}>
                <line x1={L} x2={R} y1={RY(v)} y2={RY(v)} stroke={v === 1 ? 'rgb(var(--line-strong))' : 'rgb(var(--line))'} strokeDasharray={v === 1 ? '3 3' : undefined} />
                <text x={L - 6} y={RY(v) + 4} fontSize='11' fill='rgb(var(--ink-muted))' textAnchor='end'>
                  {v}
                </text>
              </g>
            ))}
            <path d={linePath(ratio, X, RY)} fill='none' stroke='rgb(var(--ink))' strokeWidth={2} strokeLinejoin='round' />
            {ratio.map(p => (
              <circle key={p.year} cx={X(p.year)} cy={RY(p.value)} r={3} fill={p.preliminary ? 'rgb(var(--paper))' : 'rgb(var(--ink))'} stroke='rgb(var(--ink))' strokeWidth={2} />
            ))}
          </svg>
        </>
      )}
    </figure>
  )
}
