'use client'

import { useTranslations } from 'next-intl'

/** Shown while the release says it is synthetic test data: its label is the only test. */
export const isSynthetic = (label: string | undefined) => !!label && /SYNTHETIC/i.test(label)

export default function SyntheticBanner({ label, className = '' }: { label: string | undefined; className?: string }) {
  const t = useTranslations('monitor.banner')
  if (!isSynthetic(label)) return null
  return (
    <p className={`rounded-lg border border-ochre-200 bg-ochre-50 px-3 py-2 text-[0.8125rem] text-ochre-700 ${className}`}>
      <strong>{t('title')}</strong> <span className='max-lg:hidden'>{t('body', { label: label as string })}</span>{' '}
      {t('tail')}
    </p>
  )
}
