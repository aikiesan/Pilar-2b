'use client'

/**
 * The narrow card at the top left of the map: search first, then crop,
 * quantity, source, year, level and the toggles. On a phone it folds to one
 * line ("Soybean, area, PAM, 2024") that opens the rest; the search stays.
 */
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { AreaProps, Crop, MapLevel, MapSource, Metric } from '../api/types'
import type { Display } from '../lib/mapStyle'
import type { MonitorState } from '../lib/state'
import MunicipalitySearch from './MunicipalitySearch'
import Segmented from './Segmented'
import YearStepper from './YearStepper'
import { useWide } from './useWide'
import { cropKey } from '../lib/keys'

export default function ControlCard({
  state,
  crops,
  years,
  preliminaryYears,
  searchAreas,
  onChange,
  onPickArea,
}: {
  state: MonitorState
  crops: Crop[]
  years: number[]
  preliminaryYears: number[]
  searchAreas: AreaProps[]
  onChange: (patch: Partial<MonitorState>) => void
  onPickArea: (code: string) => void
}) {
  const t = useTranslations('monitor')
  // Open by default on wide screens, folded to one line on phones, until the reader chooses.
  const wide = useWide()
  const [chosen, setOpen] = useState<boolean | null>(null)
  const open = chosen ?? wide
  const crop = crops.find(c => c.code === state.crop)
  const cropLabel = (code: string) => (t.has(`crops.${cropKey(code)}`) ? t(`crops.${cropKey(code)}`) : code)

  return (
    <div className='flex flex-col gap-3 border border-t-[3px] border-ink bg-paper p-4 max-lg:gap-2 max-lg:p-3'>
      <h1 className='font-display text-[1.4375rem] font-bold leading-tight tracking-[0.04em] text-ink max-lg:hidden'>{t('title')}</h1>
      <button
        type='button'
        className='flex min-h-10 w-full items-center justify-between gap-2 border-y border-ink text-left text-[0.9375rem] font-bold text-ink focus-ring'
        aria-expanded={open}
        aria-controls='monitor-controls-full'
        onClick={() => setOpen(!open)}
      >
        <span>
          {t('controls.summary', {
            crop: cropLabel(state.crop),
            metric: t(`metrics.${state.metric}`).toLowerCase(),
            source: t(`sources.${state.source}`),
            year: state.year ?? '',
          })}
        </span>
        <ChevronDown size={16} strokeWidth={1.5} aria-hidden='true' className={open ? 'rotate-180' : ''} />
      </button>

      <MunicipalitySearch areas={searchAreas} onPick={onPickArea} />

      <div id='monitor-controls-full' className={`flex flex-col gap-3 ${open ? '' : 'hidden'}`}>
        <div>
          <label htmlFor='monitor-crop' className='mb-1 block text-[0.8125rem] text-ink-muted'>
            {t('controls.crop')}
          </label>
          <select
            id='monitor-crop'
            value={state.crop}
            onChange={e => onChange({ crop: e.target.value, area: state.area })}
            className='min-h-10 w-full border border-ink bg-paper px-3 text-[0.9375rem] text-ink focus-ring'
          >
            {crops.map(c => (
              <option key={c.code} value={c.code}>
                {cropLabel(c.code)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className='mb-1 block text-[0.8125rem] text-ink-muted'>{t('controls.quantity')}</span>
          <Segmented<Metric>
            label={t('controls.quantity')}
            value={state.metric}
            onChange={metric => onChange({ metric })}
            options={(['area', 'production', 'residue'] as const).map(m => ({
              value: m,
              label: t(`metrics.${m}`),
              disabled: m === 'residue' && !crop?.has_residue,
              reason: t('controls.residue_off'),
            }))}
          />
        </div>
        <div>
          <span className='mb-1 block text-[0.8125rem] text-ink-muted'>{t('controls.source')}</span>
          <Segmented<MapSource>
            label={t('controls.source')}
            value={state.source}
            onChange={source => onChange({ source })}
            options={(['mapbiomas', 'pam', 'ratio'] as const).map(s => ({
              value: s,
              label: t(`sources.${s}`),
              disabled: s === 'ratio' && state.metric !== 'area',
              reason: t('controls.ratio_off'),
            }))}
          />
        </div>
        <YearStepper years={years} value={state.year} preliminary={preliminaryYears} onChange={year => onChange({ year })} />
        <div>
          <span className='mb-1 block text-[0.8125rem] text-ink-muted'>{t('controls.display')}</span>
          <Segmented<Display>
            label={t('controls.display')}
            value={state.display}
            onChange={display => onChange({ display })}
            options={[
              { value: 'fill', label: t('controls.display_fill') },
              { value: 'dots', label: t('controls.display_dots') },
            ]}
          />
        </div>
        <div>
          <span className='mb-1 block text-[0.8125rem] text-ink-muted'>{t('controls.level')}</span>
          <Segmented<MapLevel>
            label={t('controls.level')}
            value={state.level}
            onChange={level => onChange({ level, area: null })}
            options={(['municipality', 'rgint', 'uf'] as const).map(l => ({ value: l, label: t(`levels.${l}`) }))}
          />
        </div>
        <label className='flex items-center gap-2 text-sm text-ink-muted'>
          <input type='checkbox' disabled className='h-[18px] w-[18px] accent-terra-600' />
          <span>{t('controls.plants_pending')}</span>
        </label>
        {preliminaryYears.length > 0 && (
          <label className='flex cursor-pointer items-center gap-2 text-sm'>
            <input
              type='checkbox'
              checked={state.prelim}
              onChange={e => onChange({ prelim: e.target.checked })}
              className='h-[18px] w-[18px] accent-terra-600 focus-ring'
            />
            <span>{t('controls.prelim', { years: preliminaryYears.join(', ') })}</span>
          </label>
        )}
      </div>
    </div>
  )
}
