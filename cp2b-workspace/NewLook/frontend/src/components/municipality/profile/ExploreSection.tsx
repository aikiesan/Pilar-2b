/**
 * "Explorar" (spec 3.9, mock v8 section "explorar"): where to go next with the
 * same data: the map, the catalog pages of the main residues, the comparison
 * and the calculator. The state ranking card comes with its page (PR 5).
 */
import { Link } from '@/navigation'
import { crawlRel } from '@/lib/crawlRel'
import { Chapter } from './parts'

export interface ExploreCard {
  key: string
  href: string
  title: string
  body: string
  cta: string
}

export default function ExploreSection({
  eyebrow,
  heading,
  lede,
  cards,
}: {
  eyebrow: string
  heading: string
  lede: string
  cards: ExploreCard[]
}) {
  return (
    <Chapter id="explorar" eyebrow={eyebrow} headline={heading} lede={lede}>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <li key={c.key}>
            <Link
              href={c.href}
              rel={crawlRel(c.href)}
              className="block h-full border border-line bg-paper-raised p-4 transition-colors hover:border-terra-600 sm:p-5"
            >
              <h3 className="text-base font-semibold text-ink">{c.title}</h3>
              <p className="mt-1 text-sm text-ink-muted">{c.body}</p>
              <span className="mt-3 inline-block text-sm font-medium text-terra-800 dark:text-terra-300">
                {c.cta} <span aria-hidden="true">→</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Chapter>
  )
}
