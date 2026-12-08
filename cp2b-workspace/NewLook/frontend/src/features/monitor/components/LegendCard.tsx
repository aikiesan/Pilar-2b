'use client'

/**
 * Plate 1's legend, at the top right of the map: what is drawn, the five
 * classes from the API's breaks, the "0" and "no value" swatches, how many
 * units have a value, and the provenance (rule, spatial unit, classes,
 * release). "About this map" opens the method in place, never as a modal.
 */
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type { MapResponse } from '../api/types'
import type { MonitorState as MonitorStateLike } from '../lib/state'
import { CLASS_COLOR, DRAWN_EDGE, classKeys } from '../lib/classes'
import StateNote from './StateNote'
import { cropKey } from '../lib/keys'
import { useMonitorFormat } from './useMonitorFormat'

function Swatch({ color, edge, dashed }: { color: string; edge?: string; dashed?: boolean }) {
  return (
    <span
      aria-hidden='true'
      className={`inline-block h-3.5 w-6 flex-none rounded-sm border ${dashed ? 'border-dashed' : ''}`}
      style={{ background: color, borderColor: edge ?? 'rgb(var(--ink) / 0.12)' }}
    />
  )
}

export default function LegendCard({
  state,
  map,
  loading,
  error,
}: {
  state: MonitorStateLike
  map: MapResponse | undefined
  loading: boolean
  error: unknown
}) {
  const t = useTranslations('monitor')
  const f = useMonitorFormat()
  const [about, setAbout] = useState(false)
  const crop = t.has(`crops.${cropKey(state.crop)}`) ? t(`crops.${cropKey(state.crop)}`) : state.crop
  const title =
    state.source === 'ratio'
      ? t('legend.title_ratio', { crop, year: state.year ?? '' })
      : t('legend.title', { crop, metric: t(`metrics.${state.metric}`).toLowerCase(), year: state.year ?? '' })

  let body: React.ReactNode
  if (error && !map) body = <StateNote error={error} />
  else if (!map) body = <StateNote loading={loading} />
  else if (map.unavailable) {
    body = (
      <div role='status' className='border-l-2 border-line-strong bg-paper-sunken px-3 py-2 text-sm'>
        <strong className='block'>{t(`legend.unavailable_title.${map.unavailable}`)}</strong>
        <span className='text-ink-muted'>{t('legend.unavailable_body', { units: t(`levels_plural.${map.level}`) })}</span>
      </div>
    )
  } else {
    const ratio = map.unit === '1'
    const b = map.breaks
    const label = (i: number) =>
      !b
        ? ''
        : i === 0
          ? t('legend.under', { v: f.short(b[0], map.unit) })
          : i === 4
            ? t('legend.over', { v: f.short(b[3], map.unit) })
            : t('legend.between', { a: f.short(b[i - 1], map.unit), b: f.short(b[i], map.unit) })
    body = (
      <>
        <p className='text-[0.8125rem] text-ink-muted'>
          {ratio ? t(`source_long.ratio`) : t('legend.source_unit', { source: t(`source_long.${map.source}`), unit: t(`units.${map.unit}`) })}
        </p>
        <ul className='flex flex-col gap-1 text-sm'>
          {b &&
            classKeys(map.unit).map((k, i) => (
              <li key={k} className='flex items-center gap-2'>
                <Swatch color={CLASS_COLOR[k]} edge={ratio ? DRAWN_EDGE : undefined} />
                {label(i)}
              </li>
            ))}
          {!b && <li className='text-ink-muted'>{t('legend.no_breaks')}</li>}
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
        <p className='border-t border-line pt-2 text-sm'>
          {t('legend.quality', {
            n: f.count(map.counts.with_value),
            total: f.count(map.counts.total),
            units: t(`levels_plural.${map.level}`),
          })}
          {map.preliminary && <span className='text-ink-muted'> {t('legend.preliminary')}</span>}
        </p>
        <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[0.8125rem]'>
          <dt className='text-ink-muted'>{t('legend.rule')}</dt>
          <dd>
            {t(`rules.${map.rule}`)} <span className='text-ink-muted'>({map.rule})</span>
          </dd>
          <dt className='text-ink-muted'>{t('legend.spatial_unit')}</dt>
          <dd>{t(`levels_long.${map.spatial_unit}`)}</dd>
          <dt className='text-ink-muted'>{t('legend.classes')}</dt>
          <dd>{t(`legend.classing.${map.classing === 'fixed' ? 'fixed' : map.breaks_source === 'api_interim' ? 'interim' : 'quantile'}`)}</dd>
          <dt className='text-ink-muted'>{t('legend.release')}</dt>
          <dd>
            {map.release_label} <span className='text-ink-muted'>({t('legend.release_id', { id: map.release_id })})</span>
          </dd>
        </dl>
      </>
    )
  }

  return (
    <section aria-labelledby='monitor-legend-title' aria-live='polite' className='flex flex-col gap-3 rounded-xl border border-line bg-paper p-4 shadow-md max-lg:shadow-none'>
      <span className='text-[0.8125rem] text-ink-muted'>{t('legend.plate')}</span>
      <h2 id='monitor-legend-title' className='text-[1.0625rem] font-bold leading-snug text-ink'>
        {title}
      </h2>
      {body}
      <button
        type='button'
        aria-expanded={about}
        aria-controls='monitor-about'
        onClick={() => setAbout(a => !a)}
        className='min-h-8 self-start text-[0.8125rem] text-terra-600 underline underline-offset-2 hover:text-terra-700 focus-ring'
      >
        {t('legend.about')}
      </button>
      {about && (
        <p id='monitor-about' className='border-l-2 border-line-strong pl-2 text-[0.8125rem] text-ink'>
          {t('legend.method')}
        </p>
      )}
    </section>
  )
}
