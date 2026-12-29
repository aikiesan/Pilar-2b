/**
 * PILAR-2b V3 - Map Legend Component (DBFZ-inspired)
 * Displays YlGnBu color scale legend with data ranges
 */

'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { DisplayMetric } from '@/types/geospatial';
import {
  getMetricSpec,
  legendItems as buildLegendItems,
  describeLegendRow,
  CVD_PALETTES,
  type CvdPaletteId,
} from '@/lib/mapMetrics';
import { BETA_FILL } from '@/lib/mapScope';
import { useCvdPalette } from '@/hooks/useCvdPalette';
import { useMapPalette } from '@/hooks/useMapPalette';
import { useFormat } from '@/hooks/useFormat';
import { useMetricText } from '@/hooks/useMetricText';
import { useTranslations } from 'next-intl';
import { isServedScenario, SCENARIO_COLOR, type MapScenarioKey } from '@/data/scenarioFactors';

// "Zero" and "No data" are deliberately separate: the near-white swatch is a
// real zero (we looked; there is none), the grey is no_data (never loaded). The
// map keeps them distinct — see MunicipalityLayer NO_DATA_STYLE / migration 025.
// Ranges, colours and units all come from the metric registry (lib/mapMetrics),
// so the legend can never drift from the choropleth it explains.
export default function MapLegend({
  displayMetric = 'biomass_tons',
  daltonic = false,
  showNationalBeta = false,
  scenario = 'baseline',
  scaleBreaks = null,
  scopeLabel = 'São Paulo', // i18n-exempt: proper noun, the same in both languages
  betaScope = false,
  perYear = false,
  empty = false,
}: {
  displayMetric?: DisplayMetric;
  daltonic?: boolean;
  /** Adds the beta swatch when the national layer is on the map. */
  showNationalBeta?: boolean;
  /** Active scenario — named in the header so the numbers are never ambiguous. */
  scenario?: MapScenarioKey;
  /**
   * The class limits the choropleth was actually painted with (adaptive, from
   * the visible São Paulo distribution). They move with the scenario and the
   * residue filter, which is the point — a legend printing a fixed ladder while
   * the map used another would be worse than no legend.
   */
  scaleBreaks?: number[] | null;
  scopeLabel?: string;
  /** True while MG is the selected pilot and is painted by the active ramp. */
  betaScope?: boolean;
  /** Biomethane beside yearly figures (Municípios, Projeto): the same limits, written per year. */
  perYear?: boolean;
  /** Nothing in the place has a value: no class is on the map, only "no data". */
  empty?: boolean;
}) {
  const t = useTranslations('Map');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const metricText = useMetricText();
  const [cvdPalette, setCvdPalette] = useCvdPalette();
  const [mapPalette] = useMapPalette();
  const spec = getMetricSpec(displayMetric);
  const rowLabels = { zero: t('legend.zero'), noData: tCommon('states.no_data') };
  const legendItems = buildLegendItems(spec, daltonic, cvdPalette, scaleBreaks, mapPalette).filter((row) => !empty || row.kind === 'noData').map((row) => ({
    color: row.color,
    label: describeLegendRow(row, (value) => format.compact(perYear ? value / spec.toDisplay(1) : value), rowLabels),
  }));
  const title = perYear ? t('ranking.legend') : metricText(displayMetric).legend;
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Biomassa is the resource itself and does not move with the scenario, so
  // naming one over it would imply a dependency that is not there.
  const scenarioApplies = displayMetric !== 'biomass_tons';
  const served = isServedScenario(scenario);

  // A change of metric, scenario or palette: the swatches blend to their new
  // colours (map-legend-swatch) and a label that changed fades in, keyed by
  // its text. Nothing fades as the legend first shows.
  const look = `${displayMetric}|${scenario}|${daltonic}|${cvdPalette}|${mapPalette}|${scopeLabel}|${betaScope}`;
  const [firstLook] = useState(look);
  const swap = look === firstLook ? '' : 'map-swap';

  return (
    <div>
      <div className="surface-light bg-paper map-card rounded-xl border border-line overflow-hidden w-40 md:w-48">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-line">
          {/* The ramp is the São Paulo ramp. Saying so in the legend header is
              the cheapest place to prevent the whole misreading — the reader is
              already looking here to decode the colours. */}
          <span key={`${title}|${scenarioApplies ? scenario : ''}`} className={`text-xs font-semibold text-ink leading-tight ${swap}`}>
            {title}
            <span className="block text-xs font-bold text-terra-700 normal-case tracking-normal">
              {scopeLabel}{betaScope ? ' · BETA' : ''}
            </span>
            {scenarioApplies && (
              <span
                className="mt-0.5 block text-xs font-bold normal-case tracking-normal"
                style={{ color: SCENARIO_COLOR[scenario] }}
              >
                {t(`scenario_${scenario}`)}
              </span>
            )}
          </span>
          <button
            data-legend-fold=""
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="-my-2 -mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-paper-sunken hover:text-ink focus-ring"
            aria-label={isCollapsed ? t('legend.expand') : t('legend.collapse')}
            aria-expanded={!isCollapsed}
          >
            {isCollapsed ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Palette selector — only in daltonic mode. Lets the user pick a
            CVD-safe palette instead of being locked to one blue ramp. */}
        {!isCollapsed && daltonic && (
          <div className="px-3 pt-2.5">
            <span className="mb-1 block text-xs font-bold text-ink-muted">
              {t('legend.cvd_palette')}
            </span>
            <div className="flex gap-1" role="radiogroup" aria-label={t('legend.cvd_palette_aria')}>
              {(Object.keys(CVD_PALETTES) as CvdPaletteId[]).map((id) => {
                const p = CVD_PALETTES[id];
                const active = cvdPalette === id;
                const name = t(`palettes.${id}.label`);
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setCvdPalette(id)}
                    title={`${name} — ${t(`palettes.${id}.note`)}`}
                    className={`flex-1 border p-1 transition-colors ${
                      active ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-line-strong'
                    }`}
                  >
                    <span className="flex h-3 w-full overflow-hidden" aria-hidden="true">
                      {p.ramp.map((c) => (
                        <span key={c} className="flex-1" style={{ backgroundColor: c }} />
                      ))}
                    </span>
                    <span className="mt-0.5 block text-xs font-semibold text-ink-muted">{name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Legend Items */}
        {!isCollapsed && (
          <div className="p-3 space-y-1.5">
            <div role="list" className="space-y-1.5">
            {legendItems.map((item, index) => (
              <div
                key={index}
                className="flex items-center gap-2.5 hover:bg-paper-sunken px-1.5 py-1 transition-colors"
                role="listitem"
              >
                {/* Color box */}
                <div
                  className="map-legend-swatch w-5 h-3.5 border border-line flex-shrink-0"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />

                {/* Label */}
                <span key={item.label} className={`text-xs text-ink font-medium flex-1 ${swap}`}>
                  {item.label}
                </span>
              </div>
            ))}
            </div>

            {/* Beta swatch, separated by a rule: it is not another step of the
                ramp, it is a different scope with a different confidence. */}
            {showNationalBeta && !betaScope && (
              <div className="pt-1.5 mt-1 border-t border-line" role="list">
                <div className="flex items-center gap-2.5 px-1.5 py-1" role="listitem">
                  <div
                    className="w-5 h-3.5 border border-line flex-shrink-0 opacity-40"
                    style={{ backgroundColor: BETA_FILL }}
                    aria-hidden="true"
                  />
                  <span className="text-xs text-ink-muted font-medium flex-1 leading-tight">
                    {t('legend.mg_beta')}
                  </span>
                </div>
              </div>
            )}

            {/* Real and Ideal (CP2b) are loaded for São Paulo only (migration 034), so
                outside SP every municipality reads no-data under them. Saying so
                here stops that being mistaken for "measured, and it is zero". With only
                São Paulo painted there is nothing to explain. */}
            {scenarioApplies && served && (betaScope || showNationalBeta) && (
              <div className="pt-1.5 mt-1 border-t border-line">
                <p className="px-1.5 text-xs leading-snug text-ink-muted">
                  {t('scenario_served_note')}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
