'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslations } from 'next-intl'

/**
 * Year as a stepper over the years the view offers (state.yearsFor). The slider
 * was dropped: the site's global range style gave it a 1.6:1 track (WCAG 1.4.11).
 */
export default function YearStepper({
  years,
  value,
  preliminary,
  onChange,
}: {
  years: number[]
  value: number | null
  preliminary: number[]
  onChange: (year: number) => void
}) {
  const t = useTranslations('monitor.controls')
  const i = value === null ? -1 : years.indexOf(value)
  const button =
    'flex h-10 w-10 items-center justify-center rounded-lg border border-line-strong bg-paper text-ink transition-colors duration-100 hover:bg-paper-sunken active:bg-line disabled:cursor-not-allowed disabled:bg-paper-sunken disabled:text-ink-muted focus-ring'
  return (
    <div>
      <span id='monitor-year-label' className='mb-1 block text-[0.8125rem] text-ink-muted'>
        {t('year')}
      </span>
      <div className='flex items-center gap-2'>
        <button type='button' className={button} aria-label={t('year_prev')} disabled={i <= 0} onClick={() => onChange(years[i - 1])}>
          <ChevronLeft size={16} strokeWidth={1.5} aria-hidden='true' />
        </button>
        <output aria-live='polite' className='flex-1 text-center text-[1.0625rem] font-bold'>
          {value === null ? '' : preliminary.includes(value) ? t('year_preliminary', { year: value }) : value}
        </output>
        <button
          type='button'
          className={button}
          aria-label={t('year_next')}
          disabled={i < 0 || i >= years.length - 1}
          onClick={() => onChange(years[i + 1])}
        >
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden='true' />
        </button>
      </div>
    </div>
  )
}
