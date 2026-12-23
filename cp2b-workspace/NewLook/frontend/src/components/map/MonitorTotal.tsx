'use client';

/**
 * The scope's total of what the Monitor paints, its change since the first bar
 * and, for a state, its share of Brazil; for SNIS, how many cities answered.
 */
import { useTranslations } from 'next-intl';
import type { MonitorYears } from './useMonitorYears';
import { useAmount } from './useAmount';

export default function MonitorTotal({ years }: { years: Pick<MonitorYears, 'total' | 'unit' | 'year'> }) {
  const t = useTranslations('Map.years');
  const amount = useAmount(years.unit);
  const { total, year } = years;
  if (!total || year === null) return null;
  const line = total.reported !== null ? [t('reported', { count: total.reported, year })] : [
    total.since !== null && total.sinceYear !== null ? t('since', { percent: amount.percent(total.since), year: total.sinceYear }) : t('in_year', { year }),
    total.share !== null ? t('share', { percent: amount.share(total.share) }) : '',
  ].filter(Boolean);
  return (
    <div data-testid="monitor-total" className="mb-1">
      <p className="leading-5 text-ink">
        <span className="text-[17px] font-semibold tabular-nums">{amount.text(total.value)}</span> {amount.unit}
      </p>
      <p className="text-ink-muted">{line.join(', ')}</p>
    </div>
  );
}
