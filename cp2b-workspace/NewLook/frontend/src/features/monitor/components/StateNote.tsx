'use client'

/**
 * What a section shows instead of a number: loading, a gap in the release,
 * an API error, or (in development) a request with no captured sample. Never
 * a zero, never a placeholder value.
 */
import { useTranslations } from 'next-intl'
import { MonitorApiError } from '../api/client'

export function errorKind(error: unknown): 'not_in_release' | 'unknown_area' | 'no_sample' | 'error' {
  if (error instanceof MonitorApiError) {
    if (error.code === 'not_in_release' || error.code === 'unknown_area' || error.code === 'no_sample') return error.code
  }
  return 'error'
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
      <p role='status' className='text-sm text-ink-muted'>
        {t('loading')}
      </p>
    )
  }
  const kind = errorKind(error)
  return (
    <div role='status' className='border-l-2 border-line-strong bg-paper-sunken px-3 py-2 text-sm text-ink'>
      <strong className='block'>{t(`${kind}_title`)}</strong>
      <span className='text-ink-muted'>{t(`${kind}_body`)}</span>
      {kind === 'error' && onRetry && (
        <button type='button' onClick={onRetry} className='ml-2 text-terra-600 underline underline-offset-2 focus-ring'>
          {t('retry')}
        </button>
      )}
    </div>
  )
}
