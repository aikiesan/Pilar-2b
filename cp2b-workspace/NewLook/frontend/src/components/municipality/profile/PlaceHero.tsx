/**
 * The top of the municipality profile (spec 3.1, mock "Onde fica"): the answer
 * to "where is it", three figures, the regions, the two actions, and the map.
 * On a wide screen the map sits beside the text; on a phone it comes first,
 * while the reading order (and the server HTML) keeps the text first.
 *
 * Props only: every string arrives translated and every figure formatted, so
 * the component never decides what a missing number says. A null answer, map
 * or caption is simply left out.
 */
import type { ReactNode } from 'react'
import { Map as MapIcon } from 'lucide-react'
import { Link } from '@/navigation'
import { crawlRel } from '@/lib/crawlRel'
import { HeaderLeaves } from '@/components/ui/ArcOrnament'

export interface HeroFact {
  label: string
  value: string
  note?: string
}

export default function PlaceHero({
  breadcrumb,
  eyebrow,
  heading,
  answer,
  facts,
  chips,
  actions,
  search,
  map,
  mapCaption,
}: {
  breadcrumb: ReactNode
  eyebrow: string
  heading: string
  answer: string | null
  facts: HeroFact[]
  /** A chip with `href` links its value (the immediate region to its page). */
  chips: { label: string; value: string; href?: string }[]
  actions: { mapHref: string; mapLabel: string; compareHref: string | null; compareLabel: string }
  /** "Not your municipality?" search, under the chips. */
  search?: ReactNode
  map: ReactNode | null
  mapCaption: string | null
}) {
  return (
    <header id="onde-fica" className="relative scroll-mt-24 overflow-hidden border-b border-line">
      <HeaderLeaves />
      <div className="relative mx-auto grid max-w-6xl gap-6 px-4 py-5 sm:px-6 lg:grid-cols-2 lg:items-start lg:gap-10 lg:px-8 lg:py-8">
        <div>
          {breadcrumb}
          <p className="eyebrow mt-4">{eyebrow}</p>
          <h1 className="mt-1 text-3xl text-ink sm:text-4xl">{heading}</h1>
          {answer && <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink">{answer}</p>}
          {facts.length > 0 && (
            <dl className="mt-5 grid grid-cols-3 gap-3 border-y border-line py-3">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt className="text-xs text-ink-muted">{fact.label}</dt>
                  <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink sm:text-2xl">{fact.value}</dd>
                  {fact.note && <dd className="text-xs text-ink-muted">{fact.note}</dd>}
                </div>
              ))}
            </dl>
          )}
          {chips.length > 0 && (
            <dl className="mt-4 flex flex-wrap gap-2 text-xs">
              {chips.map((chip) => (
                <div key={chip.label} className="flex gap-1.5 border border-line bg-paper-raised px-2 py-1">
                  <dt className="text-ink-muted">{chip.label}</dt>
                  <dd className="font-semibold text-ink">
                    {chip.href ? (
                      <Link href={chip.href} className="underline underline-offset-2 hover:text-terra-700">
                        {chip.value}
                      </Link>
                    ) : (
                      chip.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href={actions.mapHref} rel={crawlRel(actions.mapHref)} className="btn-primary inline-flex items-center gap-2">
              <MapIcon aria-hidden="true" className="h-4 w-4" />
              {actions.mapLabel}
            </Link>
            {actions.compareHref && (
              <a href={actions.compareHref} className="btn-secondary">
                {actions.compareLabel}
              </a>
            )}
          </div>
          {search && <div className="mt-4">{search}</div>}
        </div>
        {map && (
          <div className="order-first lg:order-none">
            <figure className="overflow-hidden border border-line">{map}</figure>
            {mapCaption && <p className="mt-2 text-xs text-ink-muted">{mapCaption}</p>}
          </div>
        )}
      </div>
    </header>
  )
}
