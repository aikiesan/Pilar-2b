'use client'

/**
 * Plate 1's title block and legend, at the top right of the map, set like an
 * architecture board: the plate number in a circle, a large light title, the
 * active layers as a two-column list in the mono face, then the classes.
 *
 * Each class row is also a filter (reference 11): its check hides or shows the
 * class on the map, and its range is printed beside the swatch, so nothing is
 * read from colour alone (WCAG 1.4.1). Then the 0 and "no value" swatches, the
 * line styles and what each one means, the count of units with a value, and
 * "About this map", which opens in place. The card folds to an edge tab.
 */
import { useState } from 'react'
import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { MapResponse } from '../api/types'
import type { MonitorState as MonitorStateLike } from '../lib/state'
import { CLASS_COLOR, DRAWN_EDGE, classKeys, type ClassKey } from '../lib/classes'
import StateNote, { Pictogram } from './StateNote'
import { cropKey } from '../lib/keys'
import { useMonitorFormat } from './useMonitorFormat'
import PlateNumber from './PlateNumber'

function Swatch({ color, edge, dashed }: { color: string; edge?: string; dashed?: boolean }) {
  return (
    <span
      aria-hidden='true'
      className={`inline-block h-4 w-4 flex-none border ${dashed ? 'border-dashed' : ''}`}
      style={{ background: color, borderColor: edge ?? 'rgb(var(--ink))' }}
    />
  )
}

function LineKey({ kind, label }: { kind: 'selected' | 'state' | 'grid'; label: string }) {
  const stroke = kind === 'selected' ? { w: 3, dash: undefined } : kind === 'state' ? { w: 1, dash: undefined } : { w: 1, dash: '2 3' }
  return (
    <li className='flex items-center gap-2'>
      <svg aria-hidden='true' width='24' height='8' className='flex-none'>
        <line x1='0' x2='24' y1='4' y2='4' stroke='rgb(var(--ink))' strokeWidth={stroke.w} strokeDasharray={stroke.dash} />
      </svg>
      {label}
    </li>
  )
}

type Translate = ReturnType<typeof useTranslations<'monitor'>>

/**
 * "Soybean area, 2024" for a view. Pass the /map response being shown, not the requested state:
 * with keepPreviousData the two differ while the next view loads.
 */
export function viewTitle(
  t: Translate,
  view: Pick<MapResponse, 'crop' | 'metric' | 'source'> & { year: number | null }
): string {
  const crop = t.has(`crops.${cropKey(view.crop)}`) ? t(`crops.${cropKey(view.crop)}`) : view.crop
  return view.source === 'ratio'
    ? t('legend.title_ratio', { crop, year: view.year ?? '' })
    : t('legend.title', { crop, metric: t(`metrics.${view.metric}`).toLowerCase(), year: view.year ?? '' })
}

export default function LegendCard({
  state,
  map,
  loading,
  error,
  hidden,
  onToggleClass,
  onShowAll,
  collapsed,
  onCollapsedChange,
}: {
  state: MonitorStateLike
  map: MapResponse | undefined
  loading: boolean
  error: unknown
  hidden: ReadonlySet<ClassKey>
  onToggleClass: (key: ClassKey) => void
  onShowAll: () => void
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
}) {
  const t = useTranslations('monitor')
  const f = useMonitorFormat()
  const [about, setAbout] = useState(false)
  // The heading names what the classes below show: the response on screen (kept while the next
  // view loads), or the requested view until one arrives.
  const title = viewTitle(t, map ?? { crop: state.crop, metric: state.qty, source: state.source, year: state.year })

  if (collapsed) {
    return (
      <button
        type='button'
        onClick={() => onCollapsedChange(false)}
        aria-expanded={false}
        aria-controls='monitor-legend'
        className='ml-auto flex min-h-10 items-center gap-2 rounded-xl border border-line bg-paper px-3 text-sm text-ink focus-ring'
      >
        <ChevronsLeft size={16} strokeWidth={1.5} aria-hidden='true' />
        {t('legend.open')}
      </button>
    )
  }

  let body: React.ReactNode
  if (error && !map) body = <StateNote error={error} />
  else if (!map) body = <StateNote loading={loading} />
  else if (map.unavailable) {
    body = (
      <div role='status' className='rounded-lg bg-paper-sunken px-3 py-2 text-sm'>
        <strong className='flex items-center gap-2'>
          <Pictogram kind='gap' />
          {t(`legend.unavailable_title.${map.unavailable}`)}
        </strong>
        <span className='text-ink-muted'>{t('legend.unavailable_body', { units: t(`levels_plural.${map.level}`) })}</span>
      </div>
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
    const classing = map.classing === 'fixed' ? 'fixed' : map.breaks_source === 'api_interim' || map.breaks_source === 'api_state' ? 'interim' : 'quantile'
    body = (
      <>
        <ul className='m-0 grid list-none grid-cols-2 gap-x-3 gap-y-0.5 p-0 font-mono text-[0.75rem] text-ink' aria-label={t('legend.layers')}>
          <li>• {ratio ? t('source_long.ratio') : t(`source_long.${map.source}`)}</li>
          <li>• {t(`levels_long.${map.spatial_unit}`)}</li>
          <li>• {t(`units.${map.unit}`)}</li>
          <li>• {t(`legend.classing_short.${classing}`)}</li>
          <li>• {map.rule}</li>
          <li>• {t('legend.release_id', { id: map.release_id })}</li>
        </ul>
        {b ? (
          <fieldset className='m-0 border-0 border-t border-line p-0 pt-2'>
            <legend className='sr-only'>{t('legend.filter')}</legend>
            <ul className='m-0 flex list-none flex-col gap-0.5 p-0 text-sm'>
              {classKeys(map.unit).map((key, i) => (
                <li key={key}>
                  <label className='flex min-h-7 cursor-pointer items-center gap-2'>
                    <input
                      type='checkbox'
                      checked={!hidden.has(key)}
                      onChange={() => onToggleClass(key)}
                      className='h-4 w-4 flex-none rounded-sm border-line-strong text-ink focus-ring'
                    />
                    <Swatch color={CLASS_COLOR[key]} edge={ratio ? DRAWN_EDGE : undefined} />
                    <span className={`tabular-nums ${hidden.has(key) ? 'text-ink-muted line-through' : ''}`}>{range(i)}</span>
                  </label>
                </li>
              ))}
            </ul>
            {hidden.size > 0 && (
              <button type='button' onClick={onShowAll} className='mt-1 min-h-6 text-[0.8125rem] text-terra-600 underline underline-offset-2 dark:text-terra-300 focus-ring'>
                {t('legend.show_all')}
              </button>
            )}
          </fieldset>
        ) : (
          <p className='text-sm text-ink-muted'>{t('legend.no_breaks')}</p>
        )}
        <ul className='m-0 flex list-none flex-col gap-1 p-0 text-sm'>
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
        <ul className='m-0 flex list-none flex-col gap-1 border-t border-line p-0 pt-2 text-[0.8125rem]' aria-label={t('legend.lines')}>
          <LineKey kind='selected' label={t('legend.line_selected')} />
          <LineKey kind='state' label={t('legend.line_state')} />
          <LineKey kind='grid' label={t('legend.line_grid')} />
        </ul>
        <p className='border-t border-line pt-2 text-sm'>
          {t(map.unit === '1' ? 'legend.quality_ratio' : 'legend.quality', {
            n: f.count(map.counts.with_value),
            total: f.count(map.counts.total),
            units: t(`levels_plural.${map.level}`),
          })}
          {map.preliminary && (
            <span className='ml-1 inline-flex items-center gap-1 text-ink-muted'>
              <Pictogram kind='preliminary' />
              {t('legend.preliminary')}
            </span>
          )}
        </p>
      </>
    )
  }

  return (
    <section
      id='monitor-legend'
      aria-labelledby='monitor-legend-title'
      className='flex flex-none flex-col gap-3 rounded-xl border border-line bg-paper p-4'
    >
      <div className='flex items-start justify-between gap-2'>
        <PlateNumber n={1} label={t('legend.plate_label')} />
        <button
          type='button'
          onClick={() => onCollapsedChange(true)}
          aria-expanded={true}
          aria-controls='monitor-legend'
          aria-label={t('legend.close')}
          className='flex h-8 w-8 items-center justify-center text-ink focus-ring max-lg:hidden'
        >
          <ChevronsRight size={16} strokeWidth={1.5} aria-hidden='true' />
        </button>
      </div>
      <h2 id='monitor-legend-title' aria-live='polite' className='text-[1.8125rem] font-normal leading-tight text-ink'>
        {title}
      </h2>
      {body}
      <button
        type='button'
        aria-expanded={about}
        aria-controls='monitor-about'
        onClick={() => setAbout(a => !a)}
        className='min-h-8 self-start text-[0.8125rem] text-terra-600 underline underline-offset-2 dark:text-terra-300 hover:text-terra-700 dark:hover:text-terra-200 focus-ring'
      >
        {t('legend.about')}
      </button>
      {about && (
        <p id='monitor-about' className='rounded-lg pl-2 text-[0.8125rem] text-ink'>
          {t('legend.method')}
        </p>
      )}
    </section>
  )
}
