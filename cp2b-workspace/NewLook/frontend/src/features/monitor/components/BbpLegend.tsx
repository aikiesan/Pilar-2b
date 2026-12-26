'use client'

/**
 * The bbp biomass layer's key on /map: a compact card floating over the map,
 * like the map's other legends (square corners, ink frame). The title says
 * what is drawn; the source and the rule follow in one line; then the five
 * classes from the API's breaks, each with its range in words and a check that
 * hides or shows it on the map; then 0 and "no value"; then how many units
 * have a value. Nothing here is computed: breaks, counts and labels come from
 * /map as served.
 */
import { useTranslations } from 'next-intl'
import type { MapResponse } from '../api/types'
import type { MonitorState } from '../lib/state'
import { CLASS_COLOR, DRAWN_EDGE, classKeys, type ClassKey } from '../lib/classes'
import { viewTitle } from './LegendCard'
import StateNote from './StateNote'
import { useMonitorFormat } from './useMonitorFormat'

function Swatch({ color, edge, dashed }: { color: string; edge?: string; dashed?: boolean }) {
  return (
    <span
      aria-hidden='true'
      className={`inline-block h-3.5 w-5 flex-none border ${dashed ? 'border-dashed' : ''}`}
      style={{ background: color, borderColor: edge ?? 'rgb(var(--ink) / 0.3)' }}
    />
  )
}

export default function BbpLegend({
  state,
  map,
  error,
  hidden,
  onToggleClass,
  onShowAll,
}: {
  state: MonitorState
  map: MapResponse | undefined
  error: unknown
  hidden: ReadonlySet<ClassKey>
  onToggleClass: (key: ClassKey) => void
  onShowAll: () => void
}) {
  const t = useTranslations('monitor')
  const f = useMonitorFormat()
  // Named from the response on screen (PR #79): while the next view loads, the body still shows the last one.
  const title = viewTitle(t, map ?? { crop: state.crop, metric: state.qty, source: state.source, year: state.year })

  let body: React.ReactNode
  if (error && !map) body = <StateNote error={error} />
  // No answer and no error yet: the request is on its way, or waits for /releases and /crops.
  else if (!map) body = <StateNote loading />
  else if (map.unavailable) {
    body = (
      <p role='status' className='text-xs text-ink-muted'>
        {t(`legend.unavailable_title.${map.unavailable}`)}
      </p>
    )
  } else {
    const ratio = map.unit === '1'
    const b = map.breaks
    const range = (i: number) =>
      !b
        ? ''
        : i === 0
          ? t('legend.under', { v: f.short(b[0], map.unit) })
          : i === 4
            ? t('legend.over', { v: f.short(b[3], map.unit) })
            : t('legend.between', { a: f.short(b[i - 1], map.unit), b: f.short(b[i], map.unit) })
    const classing = map.classing === 'fixed' ? 'fixed' : map.breaks_source === 'api_interim' ? 'interim' : 'quantile'
    body = (
      <>
        <p className='text-[11px] leading-snug text-ink-muted'>
          {ratio ? t('source_long.ratio') : t(`source_long.${map.source}`)}, {t(`units.${map.unit}`)}
          {map.residue_basis ? ` (${t(`residue_basis.${map.residue_basis}`)})` : ''},{' '}
          {t(`legend.classing_short.${classing}`)}
        </p>
        {b ? (
          <fieldset className='m-0 border-0 p-0'>
            <legend className='sr-only'>{t('legend.filter')}</legend>
            <ul className='m-0 flex list-none flex-col p-0 text-xs'>
              {classKeys(map.unit).map((key, i) => (
                <li key={key}>
                  <label className='flex min-h-6 cursor-pointer items-center gap-2'>
                    <input
                      type='checkbox'
                      checked={!hidden.has(key)}
                      onChange={() => onToggleClass(key)}
                      className='h-3.5 w-3.5 flex-none rounded-none border-ink text-ink focus-ring'
                    />
                    <Swatch color={CLASS_COLOR[key]} edge={ratio ? DRAWN_EDGE : undefined} />
                    <span className={`tabular-nums ${hidden.has(key) ? 'text-ink-muted line-through' : ''}`}>{range(i)}</span>
                  </label>
                </li>
              ))}
            </ul>
            {hidden.size > 0 && (
              <button type='button' onClick={onShowAll} className='min-h-6 text-[11px] text-terra-600 underline underline-offset-2 dark:text-terra-300 focus-ring'>
                {t('legend.show_all')}
              </button>
            )}
          </fieldset>
        ) : (
          <p className='text-xs text-ink-muted'>{t('legend.no_breaks')}</p>
        )}
        <ul className='m-0 flex list-none flex-col gap-1 border-t border-line p-0 pt-1.5 text-xs'>
          {!ratio && (
            <li className='flex items-center gap-2'>
              <Swatch color={CLASS_COLOR.zero} />
              {t('legend.zero')}
            </li>
          )}
          <li className='flex items-center gap-2'>
            <Swatch color={ratio ? CLASS_COLOR.blank : CLASS_COLOR.novalue} dashed={ratio} />
            {ratio ? t('legend.blank') : t('legend.novalue')}
          </li>
        </ul>
        <p className='border-t border-line pt-1.5 text-[11px] text-ink-muted'>
          {t(map.unit === '1' ? 'legend.quality_ratio' : 'legend.quality', {
            n: f.count(map.counts.with_value),
            total: f.count(map.counts.total),
            units: t(`levels_plural.${map.level}`),
          })}
        </p>
      </>
    )
  }

  return (
    <section
      aria-labelledby='bbp-legend-title'
      className='surface-light flex max-h-[calc(100dvh-11rem)] w-56 flex-col gap-1.5 overflow-y-auto border border-t-[5px] border-ink border-t-terra-600 bg-paper p-3 text-ink map-card'
    >
      <h2 id='bbp-legend-title' className='text-sm font-bold leading-tight'>
        {title}
      </h2>
      {body}
    </section>
  )
}
