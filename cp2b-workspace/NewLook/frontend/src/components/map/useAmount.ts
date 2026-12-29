'use client';

/**
 * How the Monitor's totals, bars and changes are written: a short number and
 * its unit in words. SNIS volumes come in thousands of m³ and are shown in m³,
 * so "569 mi m³" and not "569 mil mil m³".
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/hooks/useFormat';

const WORDED = ['ha', 't', 'head', 'kg', 'm3'] as const;

export function useAmount(unit: string) {
  const t = useTranslations('Map.years');
  const format = useFormat();
  return useMemo(() => {
    const thousands = unit === 'mil_m3';
    const key = WORDED.find((u) => u === (thousands ? 'm3' : unit));
    // One decimal from a million up: "10,8 mi", since "11 mi" would hide what a year changes.
    const text = (value: number) => {
      const shown = thousands ? value * 1000 : value;
      return format.compact(shown, shown >= 1e6 ? { decimals: 1 } : undefined);
    };
    const sign = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '');
    return {
      unit: key ? t(`units.${key}`) : unit,
      text,
      signed: (value: number) => sign(value) + text(Math.abs(value)),
      /** A share of one, signed: −0.108 is "−10,8%". */
      percent: (share: number) => sign(share) + format.percent(Math.abs(share) * 100),
      /** Under a twentieth of a percent would round to a zero it is not. */
      share: (share: number) => (share > 0 && share < 0.0005 ? `<${format.percent(0.1)}` : format.percent(share * 100)),
    };
  }, [unit, t, format]);
}
