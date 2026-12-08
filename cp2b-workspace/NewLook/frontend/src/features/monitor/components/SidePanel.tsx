'use client'

/**
 * Opens when a unit is clicked or found: its value with provenance, both
 * sources over time with the ratio, and its rank in its state, linked to the
 * map by hover. A side panel on desktop and a sheet under the map on a phone,
 * never a modal over the map.
 */
import { useTranslations } from 'next-intl'
import type { AreaProps, MapResponse } from '../api/types'
import { useTimeseries } from '../api/queries'
import { rankWithin, shortList } from '../lib/rank'
import type { MonitorState } from '../lib/state'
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
}) {
  const t = useTranslations('monitor')
  const f = useMonitorFormat()
  const series = useTimeseries(release, { crop: state.crop, level: state.level, code: area.code, metric: state.metric })
  const value = map && !map.unavailable ? map.values[area.code] : undefined
  const name = area.name ?? (t.has(`uf.${ufKey(area.code)}`) ? t(`uf.${ufKey(area.code)}`) : area.code)
  const place =
    state.level === 'uf'
      ? t('panel.place_uf')
      : state.level === 'rgint'
        ? t('panel.place_rgint_level', { uf: area.uf ?? '' })
        : t('panel.place_municipality', { uf: area.uf ?? '', rgint: rgintName ?? area.rgint ?? '' })

  const ranked = map && !map.unavailable && state.level !== 'uf' && area.uf
    ? rankWithin(map.values, code => unitsByCode.get(code)?.uf, area.uf)
    : []
  const own = ranked.find(r => r.code === area.code)
  const max = ranked[0]?.value ?? 0

  return (
    <aside aria-labelledby='monitor-panel-title' className='flex min-h-0 flex-col gap-3 overflow-auto rounded-xl border border-line bg-paper p-4 shadow-md max-lg:shadow-none'>
      <div className='flex items-baseline justify-between gap-2'>
        <h2 id='monitor-panel-title' className='text-[1.1875rem] font-bold text-ink'>
          {name}
        </h2>
        <button type='button' onClick={onClose} className='text-[0.8125rem] text-terra-600 underline underline-offset-2 focus-ring'>
          {t('panel.close')}
        </button>
      </div>
      <p className='text-[0.8125rem] text-ink-muted'>{place}</p>

      {map && !map.unavailable && (
        <div>
          {value === null || value === undefined ? (
            <p className='border-l-2 border-line-strong bg-paper-sunken px-3 py-2 text-sm'>
              {map.unit === '1' ? t('panel.no_ratio') : t('panel.no_value')}
            </p>
          ) : (
            <p>
              <span className='text-[1.75rem] font-bold leading-tight'>{f.value(value, map.unit)}</span>{' '}
              {map.unit !== '1' && <span>{t(`units.${map.unit}`)}</span>}
            </p>
          )}
          <p className='text-[0.8125rem] text-ink-muted'>
            {t('panel.meta', { source: t(`source_long.${map.source}`), year: map.year, rule: map.rule })}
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
                    className={`grid w-full grid-cols-[24px_minmax(0,1fr)_72px] items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-paper-sunken focus-ring ${active ? 'bg-paper-sunken font-bold' : ''} ${hovered === row.code ? 'outline outline-2 outline-ink' : ''}`}
                  >
                    <span className='text-ink-muted'>{row.rank}</span>
                    <span className='min-w-0'>
                      <span className='block truncate'>{unit?.name ?? row.code}</span>
                      <span
                        aria-hidden='true'
                        className='block h-2 rounded-r-sm bg-terra-500'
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
      <a href='#monitor-plates' className='text-sm text-terra-600 underline underline-offset-2 focus-ring'>
        {t('panel.full_view')}
      </a>
    </aside>
  )
}
