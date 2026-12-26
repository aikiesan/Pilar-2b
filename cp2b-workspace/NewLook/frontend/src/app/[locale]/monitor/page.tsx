/**
 * /monitor: the Biomass Monitor, map first. Biomass data from sources that are
 * never merged (MapBiomas observed, PAM declared), each value with its source,
 * unit, spatial unit, rule and release. Everything is read from
 * /api/v1/monitor in the browser; nothing is computed on the page.
 */
import { Suspense } from 'react'
import MonitorClient from '@/features/monitor/components/MonitorClient'

export default function MonitorPage() {
  return (
    <Suspense fallback={<div className='h-[calc(100dvh-var(--header-height))] bg-paper-sunken' />}>
      <MonitorClient />
    </Suspense>
  )
}
