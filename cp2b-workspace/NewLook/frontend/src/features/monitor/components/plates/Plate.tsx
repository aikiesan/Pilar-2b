/**
 * One plate of the "Survey atlas": the caption and its provenance in a
 * narrow margin on the left, the figure on the right. Plates are separated by
 * hairlines, never boxed in cards. Under 64rem the margin stacks above.
 */
import type { ReactNode } from 'react'
import PlateNumber from '../PlateNumber'

export default function Plate({
  id,
  number,
  numberLabel,
  title,
  caption,
  margin,
  children,
}: {
  id: string
  number: number
  numberLabel: string
  title: string
  caption?: string
  margin?: ReactNode
  children: ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className='grid grid-cols-1 gap-4 border-t border-ink py-8 first:border-t-0 lg:grid-cols-[minmax(0,3fr)_minmax(0,9fr)] lg:gap-8 lg:py-10'
    >
      <div className='flex flex-col gap-3'>
        <PlateNumber n={number} label={numberLabel} />
        <h2 id={`${id}-title`} className='text-[1.8125rem] font-normal leading-tight text-ink'>
          {title}
        </h2>
        {caption && <p className='text-[0.9375rem] text-ink'>{caption}</p>}
        {margin}
      </div>
      <div className='flex min-w-0 flex-col gap-4'>{children}</div>
    </section>
  )
}

/** The provenance list under a caption: label and value rows, never a "·" string. */
export function Provenance({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[0.8125rem]'>
      {rows.map(([label, value]) => (
        <div key={label} className='contents'>
          <dt className='text-ink-muted'>{label}</dt>
          <dd className='m-0 [overflow-wrap:anywhere]'>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
