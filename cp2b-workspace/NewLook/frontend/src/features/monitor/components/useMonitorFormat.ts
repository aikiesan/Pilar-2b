'use client'

/**
 * Number display for the Monitor. Formatting only: hectares and tonnes as
 * whole numbers in the page's locale, ratios with two decimals, and a compact
 * form for legends and axes. Nothing is rounded before it is shown.
 */
import { useFormat } from '@/hooks/useFormat'
import type { Unit } from '../api/types'

export function useMonitorFormat() {
  const format = useFormat()
  const value = (v: number, unit: Unit) =>
    unit === '1' ? format.number(v, { decimals: 2, minDecimals: 2 }) : format.number(v, { decimals: 0 })
  const short = (v: number, unit: Unit) =>
    unit === '1' ? format.number(v, { decimals: 2 }) : Math.abs(v) >= 10_000 ? format.compact(v, { decimals: 1 }) : format.number(v, { decimals: 0 })
  return { value, short, count: (n: number) => format.number(n, { decimals: 0 }), date: format.date }
}
