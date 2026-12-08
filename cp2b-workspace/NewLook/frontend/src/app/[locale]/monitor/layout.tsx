import type { ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'
import { titledMetadata } from '@/lib/pageMetadata'
import { requireMonitor } from '@/features/monitor/gate'

// The Biomass Monitor answers 404 until NEXT_PUBLIC_MONITOR_ENABLED=1 (features/monitor/flags.ts).
export async function generateMetadata() {
  requireMonitor()
  const t = await getTranslations('monitor.meta')
  return titledMetadata(t('title'), t('description'))
}

export default function Layout({ children }: { children: ReactNode }) {
  requireMonitor()
  return children
}
