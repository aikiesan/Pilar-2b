/**
 * Census age pyramid: men to the left, women to the right, the oldest band on
 * top. The same numbers are written in a visually hidden table, so they are
 * text in the server HTML for readers and search alike.
 */
import type { PyramidRow } from '@/lib/profileData'

const W = 360
const ROW = 14
const MID = 40 // the age column between the two halves
const TOP = 18

export default function AgePyramid({
  rows,
  title,
  age,
  men,
  women,
  fmt,
}: {
  rows: PyramidRow[]
  title: string
  age: string
  men: string
  women: string
  fmt: (n: number) => string
}) {
  const top = [...rows].reverse()
  const max = Math.max(1, ...rows.flatMap((r) => [r.m, r.f]))
  const half = (W - MID) / 2
  const h = TOP + top.length * ROW + 4
  return (
    <>
      <svg viewBox={`0 0 ${W} ${h}`} aria-hidden="true" className="block h-auto w-full" data-chart="pyramid">
        <text x={half / 2} y={11} textAnchor="middle" className="fill-ink-muted text-[11px]">
          {men}
        </text>
        <text x={half + MID + half / 2} y={11} textAnchor="middle" className="fill-ink-muted text-[11px]">
          {women}
        </text>
        {top.map((r, i) => {
          const y = TOP + i * ROW
          const wm = (r.m / max) * half
          const wf = (r.f / max) * half
          return (
            <g key={r.age}>
              <rect x={half - wm} y={y} width={wm} height={ROW - 3} className="fill-dusk-500" />
              <rect x={half + MID} y={y} width={wf} height={ROW - 3} className="fill-terra-600 dark:fill-terra-500" />
              <text x={half + MID / 2} y={y + ROW - 5} textAnchor="middle" className="fill-ink-muted text-[9px]">
                {r.age}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{age}</th>
              <th scope="col">{men}</th>
              <th scope="col">{women}</th>
            </tr>
          </thead>
          <tbody>
            {top.map((r) => (
              <tr key={r.age}>
                <th scope="row">{r.age}</th>
                <td>{fmt(r.m)}</td>
                <td>{fmt(r.f)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
