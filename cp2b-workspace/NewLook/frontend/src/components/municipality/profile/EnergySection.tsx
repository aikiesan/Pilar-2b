/**
 * "Energia" (spec 3.6, mock v8 section "energia"): the dark hook that turns the
 * place page towards what only CP2b has (the N4 figure, the rank, the
 * electricity it could make, where the methane would come from and the
 * calculator), then the existing biogas panels and the three steps of the
 * transition. Without N4 the chapter is one short box, with no number.
 */
import type { ReactNode } from 'react'
import { Link } from '@/navigation'
import { crawlRel } from '@/lib/crawlRel'

export interface EnergyHookView {
  eyebrow: string
  heading: string
  body: string
  /** The N4 figure in words: "10,6 milhões". */
  big: string
  bigCaption: string
  /** A stat with `href` links its value (the rank to the state ranking). */
  stats: { label: string; value: string; href?: string }[]
  mixLabel: string
  mix: { key: string; label: string; value: number; share: string; color: string }[]
  note: string
  simulate: { href: string; label: string } | null
  how: { href: string; label: string } | null
}

export interface EnergyPendingView {
  title: string
  body: string
  link: { href: string; label: string } | null
}

export default function EnergySection({
  hook,
  pending,
  steps,
  children,
}: {
  hook: EnergyHookView | null
  pending: EnergyPendingView | null
  steps: { title: string; body: string }[]
  /** The tiles, composition, levels and climate panels, already drawn. */
  children?: ReactNode
}) {
  return (
    <section id="energia" aria-labelledby="energia-h" className="scroll-mt-28 border-b border-line py-8 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-5 px-4 sm:px-6 lg:px-8">
        {hook ? (
          <>
            <Hook hook={hook} />
            {children}
            {steps.length > 0 && (
              <ol className="grid gap-4 md:grid-cols-3">
                {steps.map((s) => (
                  <li key={s.title} className="border-t-2 border-terra-600 pt-3 dark:border-terra-400">
                    <h3 className="text-base font-semibold text-ink">{s.title}</h3>
                    <p className="mt-1 text-sm text-ink-muted">{s.body}</p>
                  </li>
                ))}
              </ol>
            )}
          </>
        ) : (
          pending && (
            <div className="max-w-2xl border border-line border-l-2 border-l-terra-900 bg-paper-raised px-5 py-4">
              <h2 id="energia-h" className="text-xl text-ink">{pending.title}</h2>
              <p className="mt-2 text-ink-muted">{pending.body}</p>
              {pending.link && (
                <p className="mt-3 text-sm">
                  <Link href={pending.link.href} className="font-medium text-terra-800 underline underline-offset-4 dark:text-terra-300">
                    {pending.link.label}
                  </Link>
                </p>
              )}
            </div>
          )
        )}
      </div>
    </section>
  )
}

function Hook({ hook }: { hook: EnergyHookView }) {
  const total = hook.mix.reduce((sum, m) => sum + m.value, 0)
  return (
    <div className="grid gap-7 rounded-2xl bg-dusk-700 px-5 py-7 text-[#E6EEF1] sm:p-10 lg:grid-cols-[5fr_6fr] lg:gap-12">
      <div>
        <p className="eyebrow !text-cp2b-lima">{hook.eyebrow}</p>
        <h2 id="energia-h" className="mt-1 text-2xl text-white sm:text-3xl">{hook.heading}</h2>
        <p className="mt-3 text-[#C8D6DC]">{hook.body}</p>
        <p className="mt-6 text-[2.625rem] font-bold leading-none tracking-tight text-white sm:text-[3.5rem]">{hook.big}</p>
        <p className="mt-1.5 text-[15px] text-[#A3B5BD]">{hook.bigCaption}</p>
        <dl className="mt-6 grid grid-cols-2 gap-6 border-t border-dusk-600 pt-5">
          {hook.stats.map((s) => (
            <div key={s.label}>
              <dt className="text-xs font-medium uppercase tracking-[.14em] text-[#A3B5BD]">{s.label}</dt>
              <dd className="mt-1 text-xl font-bold text-white sm:text-2xl">
                {s.href ? (
                  <Link href={s.href} className="underline underline-offset-4 hover:text-cp2b-lima">
                    {s.value}
                  </Link>
                ) : (
                  s.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        {total > 0 && (
          <>
            <p className="font-bold text-white">{hook.mixLabel}</p>
            <span className="mt-3 flex h-3 w-full gap-[2px]" aria-hidden="true">
              {hook.mix.map((m) => (
                <span key={m.key} className="h-full rounded-sm" style={{ flex: m.value / total, background: m.color }} />
              ))}
            </span>
            <ul className="mt-3 space-y-1 text-sm">
              {hook.mix.map((m) => (
                <li key={m.key} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ background: m.color }}
                    />
                    {m.label}
                  </span>
                  <span className="tabular-nums text-white">{m.share}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-[#A3B5BD]">{hook.note}</p>
          </>
        )}
        {(hook.simulate || hook.how) && (
          <div className="mt-6 flex flex-wrap gap-3">
            {hook.simulate && (
              <Link
                href={hook.simulate.href}
                rel={crawlRel(hook.simulate.href)}
                className="inline-flex min-h-[44px] items-center rounded-md bg-cp2b-lima px-4 font-bold text-dusk-700 hover:bg-[#c8ea67]"
              >
                {hook.simulate.label}
              </Link>
            )}
            {hook.how && (
              <Link
                href={hook.how.href}
                className="inline-flex min-h-[44px] items-center rounded-md border border-[#5F7A86] px-4 text-[#E6EEF1] hover:bg-dusk-800"
              >
                {hook.how.label}
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
