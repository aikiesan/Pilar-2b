'use client'

/**
 * Opens when a unit is clicked or found: its value with provenance, both
 * sources over time with the ratio, and its rank in its state, linked to the
 * map by hover. A side panel on desktop and a sheet under the map on a phone,
 * never a modal over the map.
 */
import { useMemo } from 'react'
import { ChevronsRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { AreaProps, MapResponse } from '../api/types'
import { useTimeseries } from '../api/queries'
import { shownValue } from '../lib/classes'
import { rankWithin, shortList } from '../lib/rank'
import type { MonitorState } from '../lib/state'
import { viewTitle } from './LegendCard'
import SeriesChart from './SeriesChart'
import StateNote from './StateNote'
import { useMonitorFormat } from './useMonitorFormat'
import { ufKey } from '../lib/keys'

export default function SidePanel({
  release,
  state,
  area,
  rgintName,
  map,
  unitsByCode,
  preliminaryYears,
  hovered,
  onHover,
  onSelect,
  onClose,
  embedded,
}: {
  release: number
  state: MonitorState
  area: AreaProps
  rgintName: string | undefined
  map: MapResponse | undefined
  unitsByCode: Map<string, AreaProps>
  preliminaryYears: number[]
  hovered: string | null
  onHover: (code: string | null) => void
  onSelect: (code: string) => void
  onClose: () => void
  /**
   * Inside /map's place window: no frame of its own, the heading takes the id
   * the map focuses after a pick, a minimise button joins Close, and the link
   * to the plates below the map goes (there are none on /map). The phone
   * sheet has nothing to minimise to, so it leaves `onMinimize` out.
   */
  embedded?: { headingId: string; onMinimize?: () => void; minimizeLabel?: string }
}) {
  const t = useTranslations('monitor')
  const f = useMonitorFormat()
  const series = useTimeseries(release, { crop: state.crop, level: state.level, code: area.code, metric: state.qty })
  const value = map && !map.unavailable ? shownValue(map.values[area.code], map.unit) : null
  const name = area.name ?? (t.has(`uf.${ufKey(area.code)}`) ? t(`uf.${ufKey(area.code)}`) : area.code)
  const place =
    state.level === 'uf'
      ? t('panel.place_uf')
      : state.level === 'rgint'
        ? t('panel.place_rgint_level', { uf: area.uf ?? '' })
        : t('panel.place_municipality', { uf: area.uf ?? '', rgint: rgintName ?? area.rgint ?? '' })

  // Every unit of the map is ranked: done once per map, level and state, not on every hover.
  const ranked = useMemo(
    () =>
      map && !map.unavailable && state.level !== 'uf' && area.uf
        ? rankWithin(map.values, code => unitsByCode.get(code)?.uf, area.uf, map.unit)
        : [],
    [map, state.level, area.uf, unitsByCode],
  )
  const own = ranked.find(r => r.code === area.code)
  const max = ranked[0]?.value ?? 0

  return (
    <aside
      aria-labelledby={embedded?.headingId ?? 'monitor-panel-title'}
      className={embedded ? 'flex flex-col gap-3 bg-paper p-4' : 'flex flex-none flex-col gap-3 rounded-xl border border-line bg-paper p-4'}
    >
      <div className='flex items-baseline justify-between gap-2'>
        <h2
          id={embedded?.headingId ?? 'monitor-panel-title'}
          tabIndex={embedded ? -1 : undefined}
          className='text-[1.1875rem] font-bold text-ink outline-none'
        >
          {name}
        </h2>
        <span className='flex flex-none items-baseline gap-2'>
          {embedded?.onMinimize && (
            <button
              type='button'
              onClick={embedded.onMinimize}
              aria-label={embedded.minimizeLabel}
              title={embedded.minimizeLabel}
              className='flex h-8 w-8 items-center justify-center self-center rounded-lg border border-line-strong text-ink hover:bg-paper-sunken focus-ring'
            >
              <ChevronsRight size={16} strokeWidth={1.5} aria-hidden='true' />
            </button>
          )}
          <button type='button' onClick={onClose} className='min-h-6 min-w-6 px-1 text-[0.8125rem] text-terra-600 underline underline-offset-2 dark:text-terra-300 focus-ring'>
            {t('panel.close')}
          </button>
        </span>
      </div>
      <p className='text-[0.8125rem] text-ink-muted'>{place}</p>

      {map && !map.unavailable && (
        <div>
          {value === null ? (
            <p className='rounded-lg bg-paper-sunken px-3 py-2 text-sm'>
              {map.unit === '1' ? t('panel.no_ratio') : t('panel.no_value')}
            </p>
          ) : (
            <p>
              <span className='text-[2.0625rem] font-bold leading-none'>{f.value(value, map.unit)}</span>{' '}
              {map.unit !== '1' && <span>{t(`units.${map.unit}`)}</span>}
            </p>
          )}
          <p className='text-[0.8125rem] text-ink-muted'>
            <span className='block'>{viewTitle(t, map)}</span>
            <span className='block'>{t('panel.meta', { source: t(`source_long.${map.source}`), year: map.year, rule: map.rule })}</span>
          </p>
        </div>
      )}

      <h3 className='text-base font-bold'>{t('panel.over_time')}</h3>
      {series.data ? (
        <SeriesChart data={series.data} preliminaryYears={preliminaryYears} showPreliminary={state.prelim} compact />
      ) : (
        <StateNote error={series.error} loading={series.isLoading} onRetry={() => series.refetch()} />
      )}

      {ranked.length > 0 && area.uf && (
        <>
          <h3 className='text-base font-bold'>{t('panel.within', { uf: area.uf })}</h3>
          <p className='text-[0.8125rem] text-ink-muted'>
            {own
              ? t('panel.rank', { rank: own.rank, n: ranked.length, units: t(`levels_plural.${state.level}`) })
              : t('panel.rank_none', { n: ranked.length, units: t(`levels_plural.${state.level}`), uf: area.uf })}
          </p>
          <ol className='m-0 flex list-none flex-col gap-0.5 p-0 text-[0.8125rem]'>
            {shortList(ranked, area.code).map(row => {
              const unit = unitsByCode.get(row.code)
              const active = row.code === area.code
              return (
                <li key={row.code}>
                  <button
                    type='button'
                    onClick={() => onSelect(row.code)}
                    onMouseEnter={() => onHover(row.code)}
                    onMouseLeave={() => onHover(null)}
                    onFocus={() => onHover(row.code)}
                    onBlur={() => onHover(null)}
                    aria-current={active || undefined}
                    className={`grid w-full grid-cols-[24px_minmax(0,1fr)_72px] items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-paper-sunken focus-ring ${active ? 'bg-paper-sunken font-bold' : ''} ${hovered === row.code ? 'outline outline-2 outline-ink' : ''}`}
                  >
                    <span className='text-ink-muted'>{row.rank}</span>
                    <span className='min-w-0'>
                      <span className='block truncate'>{unit?.name ?? row.code}</span>
                      <span
                        aria-hidden='true'
                        className='block h-2 bg-terra-600'
                        style={{ width: `${max > 0 ? Math.max(2, (row.value / max) * 100) : 2}%` }}
                      />
                    </span>
                    <span className='text-right'>{f.short(row.value, map!.unit)}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </>
      )}
      {!embedded && (
        <a href='#monitor-plates' className='text-sm text-terra-600 underline underline-offset-2 dark:text-terra-300 focus-ring'>
          {t('panel.full_view')}
        </a>
      )}
    </aside>
  )
}
