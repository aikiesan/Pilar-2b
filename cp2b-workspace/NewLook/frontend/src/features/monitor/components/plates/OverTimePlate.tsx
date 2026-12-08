'use client'

/**
 * Plate 2: the selected area over time, both sources and the ratio, at full
 * size. With nothing selected it asks for Brazil, which the API answers
 * "not in this release" until bbp publishes national totals, and says so.
 */
import type React from 'react'
import { useTranslations } from 'next-intl'
import type { AreaProps, Series, Unavailable } from '../../api/types'
import { useTimeseries } from '../../api/queries'
import type { MonitorState } from '../../lib/state'
import { cropKey } from '../../lib/keys'
import SeriesChart from '../SeriesChart'
import { useWide } from '../useWide'
import StateNote from '../StateNote'
import Plate, { Provenance } from './Plate'

export default function OverTimePlate({
  release,
  state,
  area,
  areaName,
  preliminaryYears,
}: {
  release: number
  state: MonitorState
  area: AreaProps | undefined
  areaName: string | undefined
  preliminaryYears: number[]
}) {
  const t = useTranslations('monitor')
  const wide = useWide()
  const level = area ? state.level : 'brazil'
  const code = area ? area.code : 'BR'
  const series = useTimeseries(release, { crop: state.crop, level, code, metric: state.metric })
  const crop = t.has(`crops.${cropKey(state.crop)}`) ? t(`crops.${cropKey(state.crop)}`) : state.crop
  const place = area ? (areaName ?? code) : t('plates.brazil')
  const d = series.data

  return (
    <Plate
      id='monitor-plate-2'
      number={2}
      numberLabel={t('plates.label')}
      title={t('plates.over_time.title')}
      caption={t('plates.over_time.caption', { crop, metric: t(`metrics.${state.metric}`).toLowerCase(), place })}
      margin={
        <>
          {!area && <p className='text-[0.8125rem] text-ink-muted'>{t('plates.over_time.pick')}</p>}
          {d && (
            <Provenance
              rows={[
                [t('legend.unit'), t(`units.${d.unit}`)],
                [t('legend.spatial_unit'), t(`levels_long.${d.spatial_unit}`)],
                ...d.series
                  .filter(s => s.points.length > 0)
                  .map(
                    s =>
                      [
                        t(`series.${s.source}`),
                        <>
                          {t(`label_keys.${s.label_key}`)}, {t(`rules.${s.rule}`)} <span className='text-ink-muted'>({s.rule})</span>
                        </>,
                      ] as [string, React.ReactNode]
                  ),
                [t('legend.release'), d.release_label],
              ]}
            />
          )}
        </>
      }
    >
      {d ? (
        <>
          {d.series
            .filter((s): s is Series & { unavailable: Unavailable } => s.unavailable !== undefined)
            .map(s => (
              <p key={s.source} className='border-l-2 border-line-strong bg-paper-sunken px-3 py-2 text-sm'>
                {t(`plates.over_time.unavailable.${s.unavailable}`, { source: t(`series.${s.source}`) })}
              </p>
            ))}
          {d.metric === 'production' && d.series.some(s => s.label_key === 'obs_area_x_yield' && s.points.length > 0) && (
            <p className='border-l-2 border-line-strong bg-paper-sunken px-3 py-2 text-sm'>{t('plates.over_time.modelled_note')}</p>
          )}
          <SeriesChart data={d} preliminaryYears={preliminaryYears} showPreliminary={state.prelim} compact={!wide} />
        </>
      ) : (
        <StateNote error={series.error} loading={series.isLoading} onRetry={() => series.refetch()} />
      )}
    </Plate>
  )
}
