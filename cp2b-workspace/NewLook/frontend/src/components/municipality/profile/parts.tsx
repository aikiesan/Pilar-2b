/**
 * The building blocks of the profile chapters (mock "ch" / "card"): a chapter
 * with its eyebrow, headline and lede, and a panel with a title, a caption and
 * its source line.
 */
import type { ReactNode } from 'react'

export function Chapter({
  id,
  eyebrow,
  headline,
  lede,
  children,
}: {
  id: string
  eyebrow: string
  /** The chapter's figure in words; the eyebrow stands in when none was written. */
  headline: string | null
  lede: string | null
  children: ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-28 border-b border-line py-8 sm:py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-3 lg:grid-cols-2 lg:gap-10">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id={`${id}-h`} className="mt-1 text-2xl text-ink sm:text-3xl">
              {headline ?? eyebrow}
            </h2>
          </div>
          {lede && <p className="max-w-2xl text-base leading-relaxed text-ink lg:pt-6">{lede}</p>}
        </div>
        <div className="mt-6">{children}</div>
      </div>
    </section>
  )
}

export function Panel({
  title,
  caption,
  source,
  children,
  className = '',
}: {
  title: string
  caption?: string
  /** "Fonte: IBGE, Censo 2022" — already worded. */
  source?: string
  children: ReactNode
  className?: string
}) {
  return (
    <figure className={`m-0 border border-line bg-paper-raised p-4 sm:p-5 ${className}`}>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {caption && <p className="mt-0.5 text-sm text-ink-muted">{caption}</p>}
      <div className="mt-3">{children}</div>
      {source && <figcaption className="mt-3 text-xs text-ink-muted">{source}</figcaption>}
    </figure>
  )
}
