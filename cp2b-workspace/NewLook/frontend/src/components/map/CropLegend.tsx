'use client';

/**
 * CropLegend: the Biomass Monitor's key, in MapLegend's card (same width,
 * header, swatch rows and fold), so the crop map reads like the São Paulo map
 * in every scope.
 *
 * The classes are the national breaks the Monitor API served, the colours the
 * ones the map was painted with (lib/cropClasses); nothing is recomputed. A
 * source zero and "no value" close the list, off the ramp. "No value" keeps the
 * Monitor's own wording ("zero ou não informado"): bbp drops all-zero rows, so
 * a missing municipality may be either.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { MapResponse } from '@/features/monitor/api/types';
import { useFormat } from '@/hooks/useFormat';
import { cropLegendRows, type CropLegendRow } from '@/lib/cropClasses';

export interface CropLegendProps {
  map: MapResponse;
  colors: readonly string[];
  /** The painted view, e.g. "Cana-de-açúcar · Área · 2024". */
  title: string;
  scopeLabel: string;
}

export default function CropLegend({ map, colors, title, scopeLabel }: CropLegendProps) {
  const t = useTranslations('Map');
  const tm = useTranslations('monitor');
  const format = useFormat();
  const [collapsed, setCollapsed] = useState(false);
  const unit = map.unit === '1' ? '' : ` ${map.unit}`;

  const label = (row: CropLegendRow): string => {
    if (row.kind === 'zero') return t('legend.zero');
    if (row.kind === 'novalue') return tm('legend.novalue');
    if (row.from === null && row.to !== null) return `< ${format.compact(row.to)}${unit}`;
    if (row.to === null && row.from !== null) return `≥ ${format.compact(row.from)}${unit}`;
    return `${format.compact(row.from as number)}–${format.compact(row.to as number)}${unit}`;
  };
  const rows = cropLegendRows(map, colors);

  return (
    <div>
      <div className="surface-light bg-paper-raised/95 backdrop-blur-sm shadow-lg border border-ink overflow-hidden w-40 md:w-48">
        <div className="flex items-center justify-between px-3 py-2.5 bg-gradient-to-r from-paper-sunken to-paper-raised border-b border-line">
          <h2 className="text-[10px] font-semibold text-ink uppercase tracking-wide leading-tight">
            {title}
            <span className="block text-[9px] font-bold text-terra-700 normal-case tracking-normal">{scopeLabel}</span>
          </h2>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="text-ink-muted hover:text-ink-muted focus:outline-none transition-colors hover:bg-paper-sunken p-0.5"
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
                  key={`${row.kind}-${index}`}
                  role="listitem"
                  className={`flex items-center gap-2.5 hover:bg-paper-sunken px-1.5 py-1 transition-colors ${
                    row.kind === 'zero' ? 'mt-1 border-t border-line pt-1.5' : ''
                  }`}
                >
                  <div
                    className="map-legend-swatch w-5 h-3.5 border border-line flex-shrink-0"
                    style={{ backgroundColor: row.color }}
                    data-color={row.color}
                    aria-hidden="true"
                  />
                  <span className="text-[10px] text-ink font-medium flex-1">{label(row)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
