'use client'

/**
 * The narrow card at the top left of the map: search first, then crop,
 * quantity, source, year, level and the toggles. On a phone it folds to one
 * line ("Soybean, area, PAM, 2024") that opens the rest; the search stays.
 */
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { AreaProps, Crop } from '../api/types'
import type { MonitorState } from '../lib/state'
import ControlFields from './ControlFields'
import MunicipalitySearch from './MunicipalitySearch'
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
            metric: t(`metrics.${state.qty}`).toLowerCase(),
            source: t(`sources.${state.source}`),
            year: state.year ?? '',
          })}
        </span>
        <ChevronDown size={16} strokeWidth={1.5} aria-hidden='true' className={open ? 'rotate-180' : ''} />
      </button>

      <MunicipalitySearch areas={searchAreas} onPick={onPickArea} />

      <div id='monitor-controls-full' className={`flex flex-col gap-3 ${open ? '' : 'hidden'}`}>
        <ControlFields state={state} crops={crops} years={years} preliminaryYears={preliminaryYears} onChange={onChange} />
      </div>
    </div>
  )
}
