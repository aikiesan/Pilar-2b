/**
 * "Perguntas" (spec 3.8, mock v8 section "perguntas"): the questions people
 * search for, answered in visible text that search engines and AI summaries can
 * quote. A definition list, all open: nothing hidden behind a click.
 */
import { Chapter } from './parts'

export default function QuestionsSection({
  eyebrow,
  heading,
  lede,
  items,
}: {
  eyebrow: string
  heading: string
  lede: string
  items: { id: string; q: string; a: string }[]
}) {
  if (!items.length) return null
  return (
    <Chapter id="perguntas" eyebrow={eyebrow} headline={heading} lede={lede || null}>
      <dl className="grid gap-x-10 gap-y-5 md:grid-cols-2">
        {items.map((item) => (
          <div key={item.id} className="border-t border-line pt-3">
            <dt className="font-semibold text-ink">{item.q}</dt>
            <dd className="mt-1 text-ink">{item.a}</dd>
          </div>
        ))}
      </dl>
    </Chapter>
  )
}
