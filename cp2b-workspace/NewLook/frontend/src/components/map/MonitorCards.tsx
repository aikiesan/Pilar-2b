'use client';

/**
 * The Monitor's part of the floating card on the right. With nothing picked:
 * the five largest places, or who grew and fell most while the map shows the
 * change; a row opens the place. With a place picked: its own years and its
 * change, inside the place's card (PlaceResult).
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { MapLevel } from '@/features/monitor/api/types';
import { barsOf, change, largest, movers, type ChangeMap, type PlaceValue, type YearPoint } from '@/lib/monitorYears';
import { MAP_CARD_CLASS } from './mapWindowShell';
import { useAmount } from './useAmount';
import { BarsPicture } from './YearBars';

export interface MonitorTopCardProps {
  /** "Cana-de-açúcar". */
  what: string;
  unit: string;
  level: MapLevel;
  values: Record<string, number | null>;
  year: number;
  /** While the map shows the change: it and its two years. */
  changed?: ChangeMap;
  span?: readonly [number, number] | null;
  nameOf: (code: string) => string;
  onPick: (code: string) => void;
}

export function MonitorTopCard({ what, unit, level, values, year, changed, span, nameOf, onPick }: MonitorTopCardProps) {
  const t = useTranslations('Map.years');
  const amount = useAmount(unit);
  const groups = useMemo(() => {
    if (!changed) return [{ key: 'top' as const, rows: largest(values, 5) }];
    const { up, down } = movers(changed.values, 3);
    return [{ key: 'grew' as const, rows: up }, { key: 'fell' as const, rows: down }];
  }, [changed, values]);
  if (groups.every((g) => g.rows.length === 0)) return null;
  const when = changed && span ? t('range', { from: span[0], to: span[1] }) : String(year);
  const row = ({ code, value }: PlaceValue) => (
    <li key={code}>
      <button
        type="button"
        onClick={() => onPick(code)}
        className="flex min-h-6 w-full items-center justify-between gap-3 text-left text-ink hover:text-terra-800 hover:underline focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11"
      >
        <span className="min-w-0 leading-tight">{nameOf(code)}</span>
        <span className="shrink-0 font-semibold tabular-nums">{changed ? amount.signed(value) : amount.text(value)}</span>
      </button>
    </li>
  );
  return (
    <section aria-labelledby="monitor-top-title" data-testid="monitor-top-card" className={`${MAP_CARD_CLASS} px-3 py-2.5 text-xs`}>
      <h2 id="monitor-top-title" className="text-sm font-semibold leading-[18px] text-ink">{changed ? t('top_change') : t(`top.${level}`)}</h2>
      <p className="mb-0.5 text-ink-muted">{[what, when, amount.unit].join(', ')}</p>
      {groups.map(({ key, rows }) =>
        rows.length === 0 ? null : (
          <div key={key}>
            {key !== 'top' && <h3 className="mt-1 text-ink-muted">{t(key)}</h3>}
            <ul>{rows.map(row)}</ul>
          </div>
        ),
      )}
    </section>
  );
}

/** A picked place's own bars, and its change since the first of them. */
export function PlaceYears({ points, years, year, unit }: {
  points: readonly YearPoint[] | undefined;
  years: readonly number[];
  year: number;
  unit: string;
}) {
  const t = useTranslations('Map.years');
  const amount = useAmount(unit);
  const bars = useMemo(() => barsOf(points, years), [points, years]);
  if (bars.length === 0) return null;
  const from = bars[0];
  const moved = change(from.value, bars.find((b) => b.year === year)?.value);
  return (
    <div className="mt-1">
      <BarsPicture bars={bars} marked={[year]} unit={unit} />
      {year > from.year && (
        <p className="mt-1 flex justify-between gap-2 text-ink">
          <span className="text-ink-muted">{t('place_since', { year: from.year })}</span>
          <span className="tabular-nums">
            {moved
              ? amount.signed(moved.amount) + (moved.percent === null ? '' : ` (${amount.percent(moved.percent)})`)
              : t('place_none', { year: from.value === null ? from.year : year })}
          </span>
        </p>
      )}
    </div>
  );
}
