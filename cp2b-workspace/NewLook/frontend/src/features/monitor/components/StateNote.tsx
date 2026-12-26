'use client'

/**
 * What a section shows instead of a number: loading, a gap in the release,
 * an API error, or (in development) a request with no captured sample. Never
 * a zero, never a placeholder value.
 *
 * Each kind has its own pictogram, a small circle holding one primitive shape
 * (MONITOR_STYLE_REFERENCES §5), always next to its words:
 * hollow square = a gap in the release, triangle = an error, diamond = no
 * sample, dot = loading, dashed circle = a preliminary year.
 */
import { useTranslations } from 'next-intl'
import { MonitorApiError } from '../api/client'

export function errorKind(error: unknown): 'not_in_release' | 'unknown_area' | 'no_sample' | 'error' {
  if (error instanceof MonitorApiError) {
    if (error.code === 'not_in_release' || error.code === 'unknown_area' || error.code === 'no_sample') return error.code
  }
  return 'error'
}

export type PictogramKind = 'gap' | 'error' | 'sample' | 'loading' | 'preliminary'

export function Pictogram({ kind }: { kind: PictogramKind }) {
  const ink = 'rgb(var(--ink))'
  return (
    <svg aria-hidden='true' width='16' height='16' viewBox='0 0 16 16' className='flex-none'>
      <circle cx='8' cy='8' r='7' fill='none' stroke={ink} strokeWidth='1.25' strokeDasharray={kind === 'preliminary' ? '2 2' : undefined} />
      {kind === 'gap' && <rect x='5' y='5' width='6' height='6' fill='none' stroke={ink} strokeWidth='1.25' />}
      {kind === 'error' && <path d='M8 4.5 L11.5 11 L4.5 11 Z' fill={ink} />}
      {kind === 'sample' && <path d='M8 4.5 L11.5 8 L8 11.5 L4.5 8 Z' fill='none' stroke={ink} strokeWidth='1.25' />}
      {kind === 'loading' && <circle cx='8' cy='8' r='2' fill={ink} />}
    </svg>
  )
}

const PICTOGRAM: Record<ReturnType<typeof errorKind>, PictogramKind> = {
  not_in_release: 'gap',
  unknown_area: 'gap',
  no_sample: 'sample',
  error: 'error',
}

export default function StateNote({
  error,
  loading,
  onRetry,
}: {
  error?: unknown
  loading?: boolean
  onRetry?: () => void
}) {
  const t = useTranslations('monitor.states')
  if (loading) {
    return (
      <p role='status' className='flex items-center gap-2 text-sm text-ink-muted'>
        <Pictogram kind='loading' />
        {t('loading')}
      </p>
    )
  }
  const kind = errorKind(error)
  return (
    <div role='status' className='border-l-[3px] border-ink bg-paper-sunken px-3 py-2 text-sm text-ink'>
      <strong className='flex items-center gap-2'>
        <Pictogram kind={PICTOGRAM[kind]} />
        {t(`${kind}_title`)}
      </strong>
      <span className='text-ink-muted'>{t(`${kind}_body`)}</span>
      {kind === 'error' && onRetry && (
        <button type='button' onClick={onRetry} className='ml-2 min-h-6 text-terra-600 underline underline-offset-2 dark:text-terra-300 focus-ring'>
          {t('retry')}
        </button>
      )}
    </div>
  )
}
