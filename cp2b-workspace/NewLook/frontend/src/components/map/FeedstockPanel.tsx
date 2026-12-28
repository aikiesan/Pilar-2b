'use client';

/**
 * FeedstockPanel: a clicked municipality's herd, aquaculture or urban-waste
 * value, in the place window, while the Biomass Monitor paints one of them.
 * The same look as the Monitor's crop panel (SidePanel): the name, the value
 * as served with its unit, the source and year, and the rank within the state.
 *
 * There is no series: /feedstock-map serves one year at a time, and the year
 * stepper in the bar walks them. A missing value is "sem dado" (the municipality
 * did not answer SNIS, or IBGE did not publish it), never zero; a source zero is
 * shown as 0.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronsRight } from 'lucide-react';
import type { FeedstockMapResponse } from '@/features/monitor/api/types';
import { rankWithin, shortList } from '@/features/monitor/lib/rank';
import { useFormat } from '@/hooks/useFormat';
import { feedstockSource, type FeedstockVariable } from '@/lib/feedstock';

export interface FeedstockPanelProps {
  variable: FeedstockVariable;
  data: FeedstockMapResponse;
  area: { code: string; name?: string | null; uf?: string };
  /** The state's name for the place line ("SP, região intermediária Marília"). */
  place?: string;
  unitsByCode: Map<string, { name?: string | null; uf?: string }>;
  onSelect: (code: string) => void;
  onClose: () => void;
  embedded: { headingId: string; onMinimize?: () => void; minimizeLabel?: string };
}

export default function FeedstockPanel({ variable, data, area, place, unitsByCode, onSelect, onClose, embedded }: FeedstockPanelProps) {
  const t = useTranslations('Map.monitor_bar');
  const tm = useTranslations('monitor');
  const format = useFormat();
  const value = data.values[area.code];
  const unit = t.has(`units.${data.unit}`) ? t(`units.${data.unit}`) : data.unit;

  const ranked = useMemo(
    () => (area.uf ? rankWithin(data.values, (code) => unitsByCode.get(code)?.uf, area.uf) : []),
    [data.values, area.uf, unitsByCode],
  );
  const own = ranked.find((r) => r.code === area.code);
  const max = ranked[0]?.value ?? 0;

  return (
    <aside aria-labelledby={embedded.headingId} className="flex flex-col gap-3 bg-paper p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={embedded.headingId} tabIndex={-1} className="text-[1.1875rem] font-bold text-ink outline-none">
          {area.name ?? area.code}
        </h2>
        <span className="flex flex-none items-baseline gap-2">
          {embedded.onMinimize && (
            <button
              type="button"
              onClick={embedded.onMinimize}
              aria-label={embedded.minimizeLabel}
              title={embedded.minimizeLabel}
              className="flex h-8 w-8 items-center justify-center self-center rounded-lg border border-line-strong text-ink hover:bg-paper-sunken focus-ring"
            >
              <ChevronsRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={onClose} className="min-h-6 min-w-6 px-1 text-[0.8125rem] text-terra-600 underline underline-offset-2 focus-ring">
            {tm('panel.close')}
          </button>
        </span>
      </div>
      {place && <p className="text-[0.8125rem] text-ink-muted">{place}</p>}

      <div>
        {value === null || value === undefined ? (
          <p className="rounded-lg bg-paper-sunken px-3 py-2 text-sm">{t('value_none')}</p>
        ) : (
          <p>
            <span className="text-[2.0625rem] font-bold leading-none">{format.number(value)}</span> <span>{unit}</span>
          </p>
        )}
        <p className="text-[0.8125rem] text-ink-muted">
          <span className="block">{t(`feedstock.${variable}`)}</span>
          <span className="block">{t('meta', { source: t(`sources.${feedstockSource(variable)}`), year: data.year })}</span>
        </p>
      </div>

      {ranked.length > 0 && area.uf && (
        <>
          <h3 className="text-base font-bold">{t('within', { uf: area.uf })}</h3>
          {/* A 0 has a value and no rank: neither sentence is true of it. */}
          {(own || value !== 0) && (
            <p className="text-[0.8125rem] text-ink-muted">
              {own ? t('rank', { rank: own.rank, n: ranked.length, uf: area.uf }) : t('rank_none', { n: ranked.length, uf: area.uf })}
            </p>
          )}
          <ol className="m-0 flex list-none flex-col gap-0.5 p-0 text-[0.8125rem]">
            {shortList(ranked, area.code).map((row) => {
              const active = row.code === area.code;
              return (
                <li key={row.code}>
                  <button
                    type="button"
                    onClick={() => onSelect(row.code)}
                    aria-current={active || undefined}
                    className={`grid w-full grid-cols-[24px_minmax(0,1fr)_72px] items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-paper-sunken focus-ring ${active ? 'bg-paper-sunken font-bold' : ''}`}
                  >
                    <span className="text-ink-muted">{row.rank}</span>
                    <span className="min-w-0">
                      <span className="block truncate">{unitsByCode.get(row.code)?.name ?? row.code}</span>
                      <span
                        aria-hidden="true"
                        className="block h-2 bg-terra-600"
                        style={{ width: `${max > 0 ? Math.max(2, (row.value / max) * 100) : 2}%` }}
                      />
                    </span>
                    <span className="text-right">{format.compact(row.value)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </aside>
  );
}
