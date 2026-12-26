'use client';

/**
 * CropLegend: the Biomass Monitor's key, in MapLegend's card (same width,
 * header, swatch rows and fold), so the crop map reads like the São Paulo map
 * in every scope.
 *
 * The classes are the national breaks the Monitor API served, the colours the
 * ones the map was painted with (lib/cropClasses); nothing is recomputed. In a
 * crop one row closes the list, "zero ou não informado": bbp drops all-zero rows,
 * so the data cannot tell the two apart. A feedstock map keeps both.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useFormat } from '@/hooks/useFormat';
import { cropLegendRows, tooFewToClass, type CropLegendRow, type PaintMap } from '@/lib/cropClasses';
import { changeLegendRows, type ChangeMap } from '@/lib/monitorYears';
import { useAmount } from './useAmount';

/** Units the API names with a code (PR #84); PAM's ha and t read as they are. */
const WORDED_UNITS = ['head', 'kg', 'mil_m3', 't'] as const;

export interface CropLegendProps {
  map: PaintMap;
  colors: readonly string[];
  /** The painted view, e.g. "Cana-de-açúcar · Área · 2024". */
  title: string;
  scopeLabel: string;
  /**
   * The "no value" row. Defaults to the Monitor's "zero ou não informado"
   * (bbp drops all-zero rows); a feedstock map serves its zeros, so there a
   * missing value is only "sem dado".
   */
  noValueLabel?: string;
}

export default function CropLegend({ map, colors, title, scopeLabel, noValueLabel }: CropLegendProps) {
  const t = useTranslations('Map');
  const tm = useTranslations('monitor');
  const format = useFormat();
  // The served unit, in words where the API code is not one (head → cab., mil_m3 → mil m³).
  const worded = WORDED_UNITS.find((u) => u === map.unit);
  const unitWord = worded ? t(`monitor_bar.units.${worded}`) : map.unit;
  const ratio = map.unit === '1';
  const unit = ` ${unitWord}`;
  const plain = (v: number) => format.number(v, { decimals: 2 });

  const label = (row: CropLegendRow): string => {
    if (row.kind === 'few') return t('legend.few');
    if (row.kind === 'zero') return t('legend.zero');
    if (row.kind === 'novalue') return noValueLabel ?? tm(ratio ? 'legend.blank' : 'legend.novalue');
    if (ratio) {
      if (row.from === null) return tm('legend.under', { v: plain(row.to as number) });
      return row.to === null ? tm('legend.over', { v: plain(row.from) }) : tm('legend.between', { a: plain(row.from), b: plain(row.to) });
    }
    if (row.from === null && row.to !== null) return `< ${format.compact(row.to)}${unit}`;
    if (row.to === null && row.from !== null) return `≥ ${format.compact(row.from)}${unit}`;
    return `${format.compact(row.from as number)}–${format.compact(row.to as number)}${unit}`;
  };
  const rows = cropLegendRows(map, colors);

  return <LegendFrame title={title} scopeLabel={scopeLabel} note={ratio ? t('legend.ratio_note') : tooFewToClass(map) ? t('legend.few_note') : undefined} rows={rows.map((row) => ({ color: row.color, label: label(row), apart: row.kind === 'zero' }))} />;
}

/** The card, header, fold and swatch rows both of the Monitor's legends use. */
function LegendFrame({ title, scopeLabel, rows, note }: {
  title: string;
  scopeLabel: string;
  rows: readonly { color: string; label: string; apart?: boolean }[];
  note?: string;
}) {
  const t = useTranslations('Map');
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div>
      <div className="surface-light bg-paper map-card rounded-xl border border-line overflow-hidden w-40 md:w-48">
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-line">
          <h2 className="text-xs font-semibold text-ink leading-tight">
            {title}
            <span className="block text-xs font-bold text-terra-700 normal-case tracking-normal">{scopeLabel}</span>
          </h2>
          <button
            data-legend-fold=""
            onClick={() => setCollapsed(!collapsed)}
            className="-my-2 -mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-paper-sunken hover:text-ink focus-ring"
            aria-label={collapsed ? t('legend.expand') : t('legend.collapse')}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
        {!collapsed && (
          <div className="p-3">
            <div role="list" className="space-y-1.5">
              {rows.map((row, index) => (
                <div
                  key={index}
                  role="listitem"
                  className={`flex items-center gap-2.5 hover:bg-paper-sunken px-1.5 py-1 transition-colors ${
                    row.apart ? 'mt-1 border-t border-line pt-1.5' : ''
                  }`}
                >
                  <div
                    className="map-legend-swatch w-5 h-3.5 border border-line flex-shrink-0"
                    style={{ backgroundColor: row.color }}
                    data-color={row.color}
                    aria-hidden="true"
                  />
                  <span className="text-xs text-ink font-medium flex-1">{row.label}</span>
                </div>
              ))}
            </div>
            {note && <p className="mt-1 px-1.5 text-xs text-ink-muted">{note}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/** The key of the map of change: teal rose, brown fell, grey has no value in one of the two years. */
export function ChangeLegend({ map, unit, title, scopeLabel, note }: {
  map: ChangeMap;
  unit: string;
  title: string;
  /** The unit, the two years and the scope. */
  scopeLabel: string;
  note?: string;
}) {
  const t = useTranslations('Map.years');
  const amount = useAmount(unit);
  const limits = map.limits;
  const label = (kind: ReturnType<typeof changeLegendRows>[number]['kind']) => {
    if (kind === 'novalue') return t('change_legend.novalue');
    if (limits) return t(`change_legend.${kind}`, { low: amount.text(limits[0]), high: amount.text(limits[1]) });
    return kind === 'up1' || kind === 'down1' || kind === 'same' ? t(`change_few.${kind}`) : '';
  };
  return <LegendFrame title={title} scopeLabel={scopeLabel} note={note} rows={changeLegendRows(map).map(({ kind, color }) => ({ color, label: label(kind) }))} />;
}
