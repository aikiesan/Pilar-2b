/**
 * "Vizinhos" (spec 3.7, mock v8 section "vizinhos"): the methane of the
 * municipality and of its neighbours that have a page, each linking to its
 * profile, with the share and citation cards beside them.
 */
import type { ReactNode } from 'react'
import { Link } from '@/navigation'
import { BarList } from '@/components/municipality/ProfileVisuals'
import { Chapter, Panel } from './parts'

export interface NeighbourRow {
  ibge: string
  name: string
  /** The neighbour's profile; null for the municipality itself. */
  href: string | null
  n4: number
  valueLabel: string
  self: boolean
  /** The state's code when it differs from the municipality's. */
  uf: string | null
}

export default function NeighboursSection({
  eyebrow,
  headline,
  lede,
  title,
  caption,
  thisLabel,
  emptyText,
  rows,
  aside,
}: {
  eyebrow: string
  headline: string
  lede: string
  title: string
  caption: string
  thisLabel: string
  emptyText: string
  rows: NeighbourRow[]
  aside: ReactNode
}) {
  const others = rows.some((r) => !r.self)
  return (
    <Chapter id="vizinhos" eyebrow={eyebrow} headline={headline} lede={lede}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[7fr_5fr] lg:items-start">
        <Panel title={title} caption={others ? caption : undefined}>
          {others ? (
            <BarList
              label={title}
              labelWidth="minmax(7rem, 11rem)"
              rows={rows.map((r) => ({
                key: r.ibge,
                emphasis: r.self,
                value: r.n4,
                valueLabel: r.valueLabel,
                barClassName: r.self ? 'bg-terra-600 dark:bg-terra-400' : 'bg-line-strong',
                label: r.self || !r.href ? (
                  <span>
                    {r.name} <span className="font-normal text-ink-muted">· {thisLabel}</span>
                  </span>
                ) : (
                  <Link
                    href={r.href}
                    className="underline-offset-2 hover:text-terra-700 hover:underline dark:hover:text-terra-300"
                  >
                    {r.name}
                    {r.uf && <span className="ml-1 text-ink-muted">({r.uf})</span>}
                  </Link>
                ),
              }))}
            />
          ) : (
            <p className="text-ink-muted">{emptyText}</p>
          )}
        </Panel>
        <div className="grid min-w-0 grid-cols-1 content-start gap-4">{aside}</div>
      </div>
    </Chapter>
  )
}
