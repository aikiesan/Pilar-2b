import { notFound } from 'next/navigation'
import { MONITOR_ENABLED } from './flags'

/** 404 the Monitor while its switch is off (see flags.ts). */
export function requireMonitor(enabled: boolean = MONITOR_ENABLED): void {
  if (!enabled) notFound()
}
