'use client'

/**
 * Plate 4: crop area by distance to the nearest operating plant. The /reach
 * route needs the plants the bbp pull request loads, so for now the plate
 * says so and draws nothing; only the band key, which is design and not data,
 * is shown so the reader knows what is coming.
 */
import { useTranslations } from 'next-intl'
import Plate from './Plate'

export const BAND_COLORS = ['#00573A', '#178257', '#47A475', '#80C29D', '#C9D3D8'] as const
const BANDS = ['b0_30', 'b30_50', 'b50_100', 'b100_150', 'b150'] as const

export default function ReachPlate() {
  const t = useTranslations('monitor.plates')
  return (
    <Plate
      id='monitor-plate-4'
      number={4}
      numberLabel={t('label')}
      title={t('reach.title')}
      caption={t('reach.caption')}
      margin={
        <ul className='m-0 flex list-none flex-col gap-2 p-0 text-sm' aria-label={t('reach.key')}>
          {BANDS.map((band, i) => (
            <li key={band} className='flex items-center gap-2'>
              <span aria-hidden='true' className='inline-block h-4 w-4 border border-ink' style={{ background: BAND_COLORS[i] }} />
              {t(`reach.bands.${band}`)}
            </li>
          ))}
        </ul>
      }
    >
      <div
        role='status'
        className='flex min-h-[200px] flex-col justify-center gap-2 border border-ink bg-[repeating-linear-gradient(135deg,rgb(var(--paper))_0_8px,rgb(var(--paper-sunken))_8px_16px)] p-8'
      >
        <h3 className='text-[1.1875rem] font-bold'>{t('reach.pending_title')}</h3>
        <p className='max-w-prose text-ink'>{t('reach.pending_body')}</p>
      </div>
    </Plate>
  )
}
