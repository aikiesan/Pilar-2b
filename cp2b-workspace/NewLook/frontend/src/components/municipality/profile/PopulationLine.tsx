/**
 * Population at each census, from the first census the municipality appears
 * in (a municipality created in 1991 starts there, with no zero before it).
 * A dot and a value on each census; the numbers are also a hidden table.
 */
import type { HistoryPoint } from '@/lib/profileData'

const W = 360
const H = 170
const PAD_X = 28
const PAD_TOP = 22
const PAD_BOTTOM = 26

export default function PopulationLine({
  points,
  title,
  year,
  population,
  fmt,
  short,
}: {
  points: HistoryPoint[]
  title: string
  year: string
  population: string
  fmt: (n: number) => string
  /** The label over each dot: "18,9 mil". */
  short: (n: number) => string
}) {
  const sorted = [...points].sort((a, b) => a.year - b.year)
  if (sorted.length === 0) return null
  const first = sorted[0].year
  const last = sorted[sorted.length - 1].year
  const lo = Math.min(...sorted.map((p) => p.pop)) * 0.9
  const hi = Math.max(...sorted.map((p) => p.pop)) * 1.05
  const x = (y: number) => (last === first ? W / 2 : PAD_X + ((y - first) / (last - first)) * (W - 2 * PAD_X))
  const yv = (v: number) => (hi === lo ? H / 2 : PAD_TOP + (1 - (v - lo) / (hi - lo)) * (H - PAD_TOP - PAD_BOTTOM))
  const d = sorted.map((p, i) => `${i ? 'L' : 'M'} ${x(p.year).toFixed(1)} ${yv(p.pop).toFixed(1)}`).join(' ')
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="block h-auto w-full" data-chart="history">
        <line x1={PAD_X} x2={W - PAD_X} y1={H - PAD_BOTTOM} y2={H - PAD_BOTTOM} className="stroke-line" />
        <path d={d} className="fill-none stroke-terra-600 dark:stroke-terra-400" strokeWidth={2.5} />
        {sorted.map((p) => (
          <g key={p.year}>
            <circle cx={x(p.year)} cy={yv(p.pop)} r={3.5} className="fill-terra-600 stroke-paper-raised dark:fill-terra-400" strokeWidth={1.5} />
            <text x={x(p.year)} y={yv(p.pop) - 8} textAnchor="middle" className="fill-ink text-[10px]">
              {short(p.pop)}
            </text>
            <text x={x(p.year)} y={H - 8} textAnchor="middle" className="fill-ink-muted text-[10px]">
              {p.year}
            </text>
          </g>
        ))}
      </svg>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{year}</th>
              <th scope="col">{population}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.year}>
                <th scope="row">{p.year}</th>
                <td>{fmt(p.pop)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
