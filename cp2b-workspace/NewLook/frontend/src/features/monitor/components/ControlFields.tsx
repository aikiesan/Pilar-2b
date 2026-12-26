'use client'

/**
 * The Monitor's view controls: crop, quantity, source, year, display, level
 * and the toggles. Shared by the Monitor's own control card and by /map's
 * left window in the Brazil scope, so both read and write the same URL state.
 */
import { useTranslations } from 'next-intl'
import type { Crop, MapLevel, MapSource, Metric } from '../api/types'
import type { Display } from '../lib/mapStyle'
import type { MonitorState } from '../lib/state'
import Segmented from './Segmented'
import YearStepper from './YearStepper'
import { cropKey } from '../lib/keys'

export default function ControlFields({
  state,
  crops,
  years,
  preliminaryYears,
  onChange,
  hide = [],
  missingCrops,
}: {
  state: MonitorState
  crops: Crop[]
  years: number[]
  preliminaryYears: number[]
  onChange: (patch: Partial<MonitorState>) => void
  /**
   * Controls a host leaves out: /map paints PAM, filled, so it hides the source and display; its left
   * window also hides the crop, quantity and year, which the Biomass Monitor bar holds.
   */
  hide?: ReadonlyArray<'crop' | 'quantity' | 'year' | 'source' | 'display' | 'level'>
  /** Crops the place in view has no value for: listed, off, with the reason. */
  missingCrops?: { codes: ReadonlySet<string>; why: string }
}) {
  const t = useTranslations('monitor')
  const crop = crops.find(c => c.code === state.crop)
  const cropLabel = (code: string) => (t.has(`crops.${cropKey(code)}`) ? t(`crops.${cropKey(code)}`) : code)

  return (
    <>
      {!hide.includes('crop') && (
      <div>
        <label htmlFor='monitor-crop' className='mb-1 block text-[0.8125rem] text-ink-muted'>
          {t('controls.crop')}
        </label>
        <select
          id='monitor-crop'
          value={state.crop}
          onChange={e => onChange({ crop: e.target.value, area: state.area })}
          className='min-h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-[0.9375rem] text-ink focus-ring'
        >
          {crops.map(c => (
            <option key={c.code} value={c.code} disabled={missingCrops?.codes.has(c.code)}>
              {missingCrops?.codes.has(c.code) ? `${cropLabel(c.code)} (${missingCrops.why})` : cropLabel(c.code)}
            </option>
          ))}
        </select>
      </div>
      )}
      {!hide.includes('quantity') && (
      <div>
        <span className='mb-1 block text-[0.8125rem] text-ink-muted'>{t('controls.quantity')}</span>
        <Segmented<Metric>
          label={t('controls.quantity')}
          value={state.qty}
          onChange={qty => onChange({ qty })}
          options={(['area', 'production', 'residue'] as const).map(m => ({
            value: m,
            label: t(`metrics.${m}`),
            disabled: m === 'residue' && !crop?.has_residue,
            reason: t('controls.residue_off'),
          }))}
        />
      </div>
      )}
      {!hide.includes('source') && (
      <div>
        <span className='mb-1 block text-[0.8125rem] text-ink-muted'>{t('controls.source')}</span>
        <Segmented<MapSource>
          label={t('controls.source')}
          value={state.source}
          onChange={source => onChange({ source })}
          options={(['mapbiomas', 'pam', 'ratio'] as const).map(s => ({
            value: s,
            label: t(`sources.${s}`),
            disabled: (s === 'ratio' && state.qty !== 'area') || (s === 'mapbiomas' && state.qty === 'residue'),
            reason: s === 'mapbiomas' ? t('controls.mapbiomas_residue_off') : t('controls.ratio_off'),
          }))}
        />
      </div>
      )}
      {!hide.includes('year') && (
        <YearStepper years={years} value={state.year} preliminary={preliminaryYears} onChange={year => onChange({ year })} />
      )}
      {!hide.includes('display') && (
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
      )}
      {!hide.includes('level') && (
      <div>
        <span className='mb-1 block text-[0.8125rem] text-ink-muted'>{t('controls.level')}</span>
        <Segmented<MapLevel>
          label={t('controls.level')}
          value={state.level}
          onChange={level => onChange({ level, area: null })}
          options={(['municipality', 'rgint', 'uf'] as const).map(l => ({ value: l, label: t(`levels.${l}`) }))}
        />
      </div>
      )}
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
    </>
  )
}
