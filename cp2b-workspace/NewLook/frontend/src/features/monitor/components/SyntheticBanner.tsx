'use client'

import { useTranslations } from 'next-intl'

/** Shown while the release says it is synthetic test data: its label is the only test. */
export const isSynthetic = (label: string | undefined) => !!label && /SYNTHETIC/i.test(label)

/**
 * On phones and on screens under 960 px tall the long sentence is left out, so the
 * banner fits under the control card; the release label stays in the colophon.
 */
export default function SyntheticBanner({ label, className = '' }: { label: string | undefined; className?: string }) {
  const t = useTranslations('monitor.banner')
  if (!isSynthetic(label)) return null
  return (
    <p className={`border-l-[3px] border-ochre-700 bg-ochre-50 px-3 py-2 text-[0.8125rem] text-ochre-700 ${className}`}>
      <strong>{t('title')}</strong> <span className='max-lg:hidden [@media(max-height:959px)]:hidden'>{t('body', { label: label as string })}</span>{' '}
      {t('tail')}
    </p>
  )
}
