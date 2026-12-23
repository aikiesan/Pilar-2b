'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  SlidersHorizontal,
  Layers,
  Database,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  BarChart3,
  Check,
  Download,
  Grid3x3,
  Link as LinkIcon,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Link } from '@/navigation';
import type { ResidueType, BiomassType, VisualizationMode } from '@/types/map';
import type { DisplayMetric, ResidueCNMatrix, ColorMode } from '@/types/geospatial';
import { useSummaryStatistics } from '@/hooks/useGeospatialData';
import { useFormat } from '@/hooks/useFormat';
import { useMetricText } from '@/hooks/useMetricText';
import { useDataSources, useDescribeSource } from '@/hooks/useDataSources';
import { layerSources } from '@/lib/dataSources';
import Cite from '@/components/mandate/Cite';
import { DISPLAY_METRICS, METRIC_SPECS } from '@/lib/mapMetrics';
import { MiniMatrix } from './BivariateLegend';
import { ANALYSIS_IDS } from '@/lib/mapAnalyses';
import { builtInView, type AnalysisView, type MapAnalysisRef } from '@/lib/analysisRegistry';
import { DATA_EXPORT_ENABLED } from '@/lib/featureFlags';
import { MG_BETA_LAYER_ID } from '@/lib/mapScope';
import { RESIDUE_META } from '@/lib/residueMeta';
import ColorModeSelector, { buildColorModeOptions } from './ColorModeSelector';
import LayerSwatch from './LayerSwatch';
import type { Messages } from '@/types/i18n';
import {
  isServedScenario,
  DEFAULT_MAP_SCENARIO,
  MAP_SCENARIOS,
  type MapScenarioKey,
} from '@/data/scenarioFactors';

/** The `Map` translator, handed to the section components below. */
type MapTranslator = ReturnType<typeof useTranslations<'Map'>>;

// ── Types ──────────────────────────────────────────────────────────────────────

interface Layer {
  id: string;
  name: string;
  visible: boolean;
  /** Shown off and locked, with this line under it (Brasil: a layer loaded for São Paulo only). */
  disabledReason?: string;
}

interface DesktopLeftPanelProps {
  selectedResidues: ResidueType[];
  onResiduesChange: (r: ResidueType[]) => void;
  biomassType: BiomassType;
  onBiomassTypeChange: (t: BiomassType) => void;
  visualizationMode: VisualizationMode;
  onVisualizationModeChange: (m: VisualizationMode) => void;
  opacity: number;
  onOpacityChange: (v: number) => void;
  layers: Layer[];
  onLayerToggle: (id: string, visible: boolean) => void;
  municipalityCount: number;
  totalMunicipalities: number;
  /** Non-SP municipalities currently drawn as beta context (0 when hidden). */
  betaMunicipalityCount?: number;
  onOpenExport: () => void;
  displayMetric?: DisplayMetric;
  onDisplayMetricChange?: (metric: DisplayMetric) => void;
  cnMatrix?: ResidueCNMatrix | null;
  colorMode: ColorMode;
  onColorModeChange: (mode: ColorMode) => void;
  /** False when the current scope has no per-residue breakdown (outside SP). */
  residueBreakdownAvailable?: boolean;
  availableResidueCategories?: Array<'agricultural' | 'livestock' | 'urban'>;
  scopeUf?: 'SP' | 'MG';
  /** Active map scenario — the headline strip follows it. */
  scenario?: MapScenarioKey;
  onScenarioChange?: (scenario: MapScenarioKey) => void;
  daltonic?: boolean;
  onToggleDaltonic?: () => void;
  /** The bivariate analysis painting the map, if any. */
  activeAnalysis?: MapAnalysisRef | null;
  onAnalysisChange?: (ref: MapAnalysisRef | null) => void;
  /** Registry analyses this account may see (GET /analyses), after the four. */
  registryAnalyses?: readonly AnalysisView[];
  /** Folded to its edge strip. Controlled by the map, which keeps its controls clear of the window. */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /**
   * Brasil: the same window, titled for the country. The CP2B strip, the
   * analyses and the CP2B "O mapa mostra" go (they describe SP and MG's biogas
   * map). Camadas comes first, under a notice if there is one, and the level
   * stays in view below the scroll; the Biomass Monitor bar picks the crop.
   */
  brazil?: { title: string; notice?: React.ReactNode; controls: React.ReactNode };
}

// ── Constants ─────────────────────────────────────────────────────────────────

type LayerGroupKey = `layerGroups.${keyof Messages['Map']['layerGroups']}`;

const LAYER_GROUPS: { labelKey: LayerGroupKey; ids: readonly string[] }[] = [
  { labelKey: 'layerGroups.base', ids: ['municipalities', MG_BETA_LAYER_ID, 'intermediate-regions'] },
  { labelKey: 'layerGroups.environmental', ids: ['mapbiomas'] },
  {
    labelKey: 'layerGroups.infrastructure',
    ids: [
      'biogas_plant', 'ethanol_plant', 'biomass_thermal_plant', 'biodiesel_plant',
      'slaughterhouse', 'substation', 'transmission_line',
      'gas_pipeline_transport', 'gas_pipeline_distribution', 'etes', 'railways',
    ],
  },
  // Os três blocos abaixo são grupos próprios, não um apêndice de
  // "Infraestrutura". Eles respondem perguntas diferentes — para onde escoa,
  // onde não se pode instalar, como se transporta — e a lista de vinte toggles
  // que sairia de juntá-los apagaria exatamente essa distinção.
  {
    labelKey: 'layerGroups.gasRoute',
    ids: [
      'gas_delivery_point', 'compression_station', 'gas_processing_unit',
      'gas_pipeline_outflow',
    ],
  },
  {
    labelKey: 'layerGroups.siteRestriction',
    ids: ['protected_area_state', 'indigenous_territory', 'settlement'],
  },
  {
    labelKey: 'layerGroups.logistics',
    ids: ['highway_state', 'highway_federal'],
  },
] as const;

/** One switch for every on/off setting of the window. */
function Switch({ on, label, onToggle, disabled = false, describedBy, onClass = 'border-terra-800 bg-terra-800' }: {
  on: boolean;
  label: string;
  onToggle: () => void;
  disabled?: boolean;
  describedBy?: string;
  onClass?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={onToggle}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-40 ${
        on ? onClass : 'border-line-strong bg-line'
      }`}
    >
      <span className={`absolute left-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-paper shadow-sm transition-transform ${on ? 'translate-x-4' : ''}`} />
    </button>
  );
}

// ── Section components ────────────────────────────────────────────────────────

// The analyses: four questions, each a 3×3 bivariate map (lib/mapAnalyses).
// They sit first because they are the answers; the metric and the layers below
// are for whoever wants to build a reading of their own.
function AnalysesSection({
  activeAnalysis, onAnalysisChange, registry,
}: {
  activeAnalysis: MapAnalysisRef | null;
  onAnalysisChange: (ref: MapAnalysisRef | null) => void;
  registry: readonly AnalysisView[];
}) {
  const t = useTranslations('Map.analyses');
  const card = (view: AnalysisView, axes: string) => {
    const active = activeAnalysis === view.ref;
    return (
      <button
        key={view.ref}
        type="button"
        aria-pressed={active}
        onClick={() => onAnalysisChange(active ? null : view.ref)}
        title={view.question}
        className={`flex flex-col gap-1.5 border p-2 text-left transition-colors duration-100 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-terra-600 ${
          active ? 'border-ink bg-paper-sunken shadow-[inset_0_-3px_0_rgb(var(--terra))]' : 'border-line bg-paper hover:border-ink hover:bg-paper-sunken'
        }`}
      >
        <MiniMatrix answerCell={view.answerCell} />
        <span className="text-xs font-semibold leading-tight text-ink">{view.title}</span>
        <span className="text-[10px] leading-tight text-ink-muted">{axes}</span>
      </button>
    );
  };
  return (
    <section id="map-panel-analyses" aria-labelledby="map-panel-analyses-h" data-tour="map-tabs">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h2 id="map-panel-analyses-h" className="text-[0.8125rem] font-bold text-ink">{t('heading')}</h2>
        <span className="text-[10px] text-ink-muted">{t('heading_note')}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {ANALYSIS_IDS.map((id) => card(builtInView(id, t), t(`${id}.axes`)))}
      </div>
      {registry.length > 0 && (
        <>
          <h3 className="mb-1.5 mt-3 text-[0.8125rem] font-bold text-ink">{t('registry_section')}</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {registry.map((view) => card(view, `${view.xLabel} × ${view.yLabel}`))}
          </div>
        </>
      )}
      <p className="mt-1.5 text-[10px] leading-snug text-ink-muted">{t('themes_hint')}</p>
    </section>
  );
}

// What the choropleth paints and how. Crops (PAM) are painted from the Biomass
// Monitor over the map, which also holds the colour scale.
function MapShowsSection({
  visualizationMode, onVisualizationModeChange,
  displayMetric = 'biomass_tons', onDisplayMetricChange, analysisActive, t,
  colorMode, onColorModeChange, scopeUf,
  selectedResidues, onResiduesChange, enabledCategories,
  biomassType, onBiomassTypeChange,
  scenario, onScenarioChange, daltonic, onToggleDaltonic,
}: {
  scenario: MapScenarioKey;
  onScenarioChange?: (scenario: MapScenarioKey) => void;
  daltonic: boolean;
  onToggleDaltonic?: () => void;
  visualizationMode: VisualizationMode;
  onVisualizationModeChange: (m: VisualizationMode) => void;
  displayMetric?: DisplayMetric;
  onDisplayMetricChange?: (metric: DisplayMetric) => void;
  analysisActive: boolean;
  t: MapTranslator;
  colorMode: ColorMode;
  onColorModeChange: (mode: ColorMode) => void;
  scopeUf: 'SP' | 'MG';
  selectedResidues: ResidueType[];
  onResiduesChange: (r: ResidueType[]) => void;
  enabledCategories: readonly ('agricultural' | 'livestock' | 'urban')[];
  biomassType: BiomassType;
  onBiomassTypeChange: (type: BiomassType) => void;
}) {
  const [residuesOpen, setResiduesOpen] = useState(selectedResidues.length > 0);
  const toggleResidue = (r: ResidueType) =>
    onResiduesChange(selectedResidues.includes(r) ? selectedResidues.filter((x) => x !== r) : [...selectedResidues, r]);
  const metricText = useMetricText();
  const vizModes: { value: VisualizationMode; label: string }[] = [
    { value: 'choropleth', label: t('vizModes.choropleth') },
    { value: 'dots', label: t('vizModes.dots') },
    { value: 'symbols', label: t('vizModes.symbols') },
  ];
  // The Monitor's segmented control: ink frame, a sunken step and a terra rule under the one that is on.
  const segment = (on: boolean) =>
    `min-h-[32px] border-r border-line-strong px-1 text-[11px] transition-colors duration-100 last:border-r-0 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-terra-600 ${
      on ? 'bg-paper-sunken font-bold text-ink shadow-[inset_0_-3px_0_rgb(var(--terra))]' : 'bg-paper text-ink hover:bg-paper-sunken'
    }`;

  return (
    <section id="map-panel-shows" aria-labelledby="map-panel-shows-h" className="space-y-1.5">
      <h2 id="map-panel-shows-h" className="text-[0.8125rem] font-bold text-ink">{t('panel.shows')}</h2>
      {onDisplayMetricChange && (
        <div data-tour="map-metric" role="group" aria-label={t('panel.metric_aria')} className="grid grid-cols-4 overflow-hidden rounded-lg border border-line-strong">
          {DISPLAY_METRICS.map((m) => {
            const spec = METRIC_SPECS[m];
            // While an analysis paints the map, no metric is "on".
            const active = !analysisActive && displayMetric === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onDisplayMetricChange(m)}
                aria-pressed={active}
                title={metricText(m).legend}
                className={`${segment(active)} flex min-w-0 flex-col items-center justify-center gap-1 py-1 !text-[10px]`}
              >
                <span className="truncate">{metricText(m).label}</span>
                {/* The metric's own map ramp: the control and the map agree on hue. */}
                <span aria-hidden="true" className="block h-0.5 w-8" style={{ background: `linear-gradient(to right, ${spec.ramp.join(',')})` }} />
              </button>
            );
          })}
        </div>
      )}
      <div data-tour="map-viz" role="group" aria-label={t('vizModes.label')} className="grid grid-cols-3 overflow-hidden rounded-lg border border-line-strong">
        {vizModes.map((opt) => {
          const active = visualizationMode === opt.value;
          return (
            <button key={opt.value} type="button" aria-pressed={active} onClick={() => onVisualizationModeChange(opt.value)} className={segment(active)}>
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* The sector the map counts: every residue, or one sector's. Presets
          were the only way to it on a desktop; it is one row here now. A
          sector the state has no data for (MG) is shown but off. */}
      <div data-tour="map-sector" role="group" aria-label={t('biomassTypes.label')} className="grid grid-cols-4 overflow-hidden rounded-lg border border-line-strong">
        {(['total', 'agricultural', 'livestock', 'urban'] as const).map((type) => {
          const available = type === 'total' || enabledCategories.includes(type);
          const active = !analysisActive && biomassType === type;
          return (
            <button
              key={type}
              type="button"
              aria-pressed={active}
              disabled={!available}
              onClick={() => onBiomassTypeChange(type)}
              className={`${segment(active)} truncate disabled:cursor-not-allowed disabled:opacity-40`}
            >
              {type === 'total' ? t('panel.sector_total') : t(`categories.${type}`)}
            </button>
          );
        })}
      </div>

      {/* The scenario the potential is counted in: a setting of the map, like the ones above. */}
      {onScenarioChange && (
        <div data-tour="map-scenario" className="flex items-center gap-3">
          <span className="w-16 shrink-0 text-xs text-ink-muted">{t('scenario_label')}</span>
          <div role="group" aria-label={t('scenario_label')} className="grid flex-1 auto-cols-fr grid-flow-col overflow-hidden rounded-lg border border-line-strong">
            {MAP_SCENARIOS.map(({ key }) => (
              <button
                key={key}
                type="button"
                aria-pressed={scenario === key}
                title={key === 'fronteira' || key === 'real' || key === 'ideal' ? t(`scenario_${key}_tip`) : undefined}
                onClick={() => onScenarioChange(key)}
                className={segment(scenario === key)}
              >
                {t(`scenario_${key}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* What the choropleth colours by: the metric, or the residue profile. */}
      {visualizationMode === 'choropleth' && !analysisActive && (
        <ColorModeSelector
          className="pt-1"
          label={t('colorModes.label')}
          colorMode={colorMode}
          onColorModeChange={onColorModeChange}
          variant="desktop"
          options={buildColorModeOptions(
            displayMetric === 'biomass_tons' ? t('colorModes.biomass') : t('colorModes.biogas'),
            t,
            scopeUf,
          )}
        />
      )}

      {/* The colour-blind safe ramp. */}
      {onToggleDaltonic && (
        <div className="flex min-h-8 items-center justify-between gap-2" title={t('daltonic.title')}>
          <span className="text-xs text-ink">{t('daltonic.toggle')}</span>
          <Switch on={daltonic} label={t('daltonic.toggle')} onToggle={onToggleDaltonic} />
        </div>
      )}

      {/* Residue filter: the map counts only the residues picked here. */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setResiduesOpen((v) => !v)}
          aria-expanded={residuesOpen}
          className="flex min-h-[32px] w-full items-center justify-between text-[0.8125rem] font-bold text-ink hover:text-terra-700"
        >
          <span>
            {t('residueFilter.label')}
            {selectedResidues.length > 0 && <span className="ml-1.5 text-terra-700">({selectedResidues.length})</span>}
          </span>
          {residuesOpen ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
        {residuesOpen && (
          <div className="mt-1 space-y-2">
            {enabledCategories.length < 3 && (
              <p className="text-[11px] leading-snug text-ink-muted">{t('mobile.mg_filters_note')}</p>
            )}
            {(['agricultural', 'livestock', 'urban'] as const).map((cat) => {
              const available = enabledCategories.includes(cat);
              return (
                <div key={cat} className={available ? '' : 'opacity-40'}>
                  <p className="mb-1 text-[10px] font-semibold text-ink-muted">{t(`categories.${cat}`)}</p>
                  <div className="flex flex-wrap gap-1">
                    {RESIDUE_META.filter((r) => r.category === cat).map((r) => {
                      const on = selectedResidues.includes(r.value);
                      return (
                        <button
                          key={r.value}
                          type="button"
                          disabled={!available}
                          aria-pressed={on}
                          onClick={() => toggleResidue(r.value)}
                          className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 disabled:cursor-not-allowed ${
                            on ? 'border-ink bg-paper-sunken font-semibold text-ink' : 'border-line text-ink-muted hover:bg-paper-sunken hover:text-ink'
                          }`}
                        >
                          {t(`residues.${r.value}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {selectedResidues.length > 0 && (
              <button type="button" onClick={() => onResiduesChange([])} className="text-[11px] font-medium text-terra-700 underline-offset-2 hover:underline">
                {t('residueFilter.clearFilters')} ({selectedResidues.length})
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function LayersSection({
  opacity, onOpacityChange, layers, onLayerToggle, t,
}: {
  opacity: number;
  onOpacityChange: (v: number) => void;
  layers: Layer[];
  onLayerToggle: (id: string, visible: boolean) => void;
  t: MapTranslator;
}) {
  const opacityId = useId();
  const sources = useDataSources();
  const describeSource = useDescribeSource();

  const grouped: { labelKey: LayerGroupKey; items: Layer[] }[] = [];
  for (const group of LAYER_GROUPS) {
    const items = group.ids.map(id => layers.find(l => l.id === id)).filter((l): l is Layer => l !== undefined);
    if (items.length > 0) grouped.push({ labelKey: group.labelKey, items });
  }
  const groupedIds = new Set<string>(LAYER_GROUPS.flatMap(g => [...g.ids]));
  const ungrouped = layers.filter(l => !groupedIds.has(l.id));
  if (ungrouped.length > 0) {
    const infraGroup = grouped.find(g => g.labelKey === 'layerGroups.infrastructure');
    if (infraGroup) infraGroup.items.push(...ungrouped);
    else grouped.push({ labelKey: 'layerGroups.infrastructure', items: ungrouped });
  }

  // Brasil: the groups with a national layer come first; one that is all locked waits below.
  const allLocked = (items: Layer[]) => items.every(l => l.disabledReason !== undefined);
  grouped.sort((a, b) => Number(allLocked(a.items)) - Number(allLocked(b.items)));

  // The base and infrastructure groups start open, unless all their layers are locked; the reader opens the rest.
  const [opened, setOpened] = useState<Set<LayerGroupKey>>(
    () => new Set(
      grouped
        .filter(g => ['layerGroups.base', 'layerGroups.infrastructure'].includes(g.labelKey) && !allLocked(g.items))
        .map(g => g.labelKey),
    )
  );
  const toggleGroup = (key: LayerGroupKey) =>
    setOpened(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const onCount = layers.filter(l => l.visible).length;

  return (
    <section id="map-panel-layers" aria-labelledby="map-panel-layers-h">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 id="map-panel-layers-h" className="text-[0.8125rem] font-bold text-ink">{t('panels.layers')}</h2>
        <span className="text-[10px] text-ink-muted">{t('panel.layers_on', { count: onCount })}</span>
      </div>
      <div className="divide-y divide-line">
        {grouped.map(group => {
          const on = group.items.filter(l => l.visible).length;
          const open = opened.has(group.labelKey);
          const panelId = `layers-${group.labelKey.split('.')[1]}`;
          return (
            <div key={group.labelKey} className="py-0.5">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => toggleGroup(group.labelKey)}
                className="flex min-h-[30px] w-full items-center gap-1.5 text-left text-xs font-semibold text-ink hover:text-terra-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600"
              >
                <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
                <span className="flex-1 truncate">{t(group.labelKey)}</span>
                <span className={`min-w-[1.25rem] px-1.5 text-center text-[10px] tabular-nums ${on > 0 ? 'bg-ink font-semibold text-paper' : 'bg-paper-sunken text-ink-muted'}`}>
                  {on}/{group.items.length}
                </span>
              </button>
              {open && (
                <ul id={panelId} className="pb-1 pl-5">
                  {group.items.map(layer => {
                    const isBeta = layer.id === MG_BETA_LAYER_ID;
                    const locked = layer.disabledReason !== undefined;
                    return (
                      <li key={layer.id} className="py-0.5">
                        <div className="flex min-h-[26px] items-center justify-between gap-2">
                          <span className={`flex min-w-0 items-center gap-2 text-xs ${isBeta || locked ? 'text-ink-muted' : 'text-ink'}`}>
                            <LayerSwatch id={layer.id} />
                            {/* The national source, the same in ten rows, is in the title and in the citation of a layer that is on. */}
                            <span className="truncate" title={layer.name}>{layer.name.replace(' (MapBiomas, BR)', '')}</span>
                          </span>
                          <Switch
                            on={layer.visible}
                            label={layer.name}
                            describedBy={locked ? `${layer.id}-locked` : undefined}
                            disabled={locked}
                            onClass={isBeta ? 'border-amber-600 bg-amber-600' : undefined}
                            onToggle={() => onLayerToggle(layer.id, !layer.visible)}
                          />
                        </div>
                        {/* The caveat sits with the switch, not in a tooltip: this is
                            the one moment the user is deciding whether to trust the
                            layer, so it is the one place the disclosure must be free. */}
                        {locked ? (
                          <p id={`${layer.id}-locked`} className="mt-0.5 pr-10 text-[9px] leading-snug text-ink-muted">{layer.disabledReason}</p>
                        ) : isBeta && (
                          <p className="mt-0.5 pr-10 text-[9px] leading-snug text-amber-700">{t('beta.notice')}</p>
                        )}
                        {/* The source of what is on the map, once it is on the map. */}
                        {layer.visible && (
                          <Cite sources={layerSources(sources, layer.id)} describe={describeSource} className="!ml-0 mt-0.5" />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-2">
        <label htmlFor={opacityId} className="mb-1 block text-[0.8125rem] font-bold text-ink">
          {t('opacity.label')}: {Math.round(opacity * 100)}%
        </label>
        <input
          id={opacityId} type="range" min="0.3" max="1" step="0.05" value={opacity}
          aria-valuetext={`${Math.round(opacity * 100)}%`}
          onChange={e => onOpacityChange(parseFloat(e.target.value))}
          className="h-1.5 w-full cursor-pointer accent-terra-600"
        />
      </div>
    </section>
  );
}

// The few actions that are not map settings: compare, share, and where the
// data comes from. Each layer cites its own source when it is on. Compare
// opens the comparison page until Compare on the map (a click tool) replaces it.
function PanelFooter({ onOpenExport, national = false, t }: {
  onOpenExport: () => void;
  /** Brasil: compare and export read the CP2B map of SP and MG, so only the link and the sources stay. */
  national?: boolean;
  t: MapTranslator;
}) {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: nothing to undo */
    }
  };
  const item = 'flex min-h-[36px] flex-auto items-center justify-center gap-1 whitespace-nowrap px-1 text-[11px] text-ink transition-colors duration-100 hover:bg-paper-sunken focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-terra-600';
  return (
    <footer className="flex shrink-0 gap-1 border-t border-line px-2 py-1.5">
      {!national && (
        <Link href="/compare" className={item}>
          <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />{t('tools.compare')}
        </Link>
      )}
      {!national && DATA_EXPORT_ENABLED && (
        <button type="button" onClick={onOpenExport} className={item}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />{t('tools.export')}
        </button>
      )}
      <button type="button" onClick={copyLink} className={item} aria-live="polite">
        {copied ? <Check className="h-3.5 w-3.5 text-terra-700" aria-hidden="true" /> : <LinkIcon className="h-3.5 w-3.5" aria-hidden="true" />}
        {copied ? t('panel.copied') : t('panel.copy_link')}
      </button>
      <Link href="/data" className={item}>
        <Database className="h-3.5 w-3.5" aria-hidden="true" />{t('panels.dataSources')}
      </Link>
    </footer>
  );
}

// The headline strip. Every number in it is São Paulo — the summary endpoint is
// SP-scoped and the count is SP-scoped — so the strip says "SP" in the text
// itself rather than relying on the reader to remember it.
function StatStrip({ municipalityCount, totalMunicipalities, filterCount, betaMunicipalityCount = 0, scenario, scopeUf = 'SP' }: {
  municipalityCount: number;
  totalMunicipalities: number;
  filterCount: number;
  betaMunicipalityCount?: number;
  scenario: MapScenarioKey;
  scopeUf?: 'SP' | 'MG';
}) {
  const tMap = useTranslations('Map');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const { data } = useSummaryStatistics();
  // The strip used to show `total_biogas_m3_year` — 19.9 bi, the THEORETICAL
  // volume, with no availability correction and no relation to the scenario the
  // map is painting. It now follows the toggle: 5.97 bi in Real (CP2b N4),
  // 7.00 bi in Ideal (CP2b N3), the v5.1 reference scenario. The band scenarios
  // have no served total, so they fall back to the legacy number — labelled as
  // the theoretical figure it is, never as the platform's headline.
  const tier = scopeUf === 'SP' && isServedScenario(scenario) ? data?.scenarios?.[scenario] : undefined;
  const headline = scopeUf === 'SP' ? (tier ? tier.ch4_m3_year : data?.total_biogas_m3_year) : undefined;
  const headlineLabel = `${tCommon('units.nm3_ch4_year')} · ${
    tier ? tMap(`scenario_${scenario}`) : tMap('stat_strip.theoretical')
  }`;
  return (
    <div className="px-3 py-2 border-b border-line bg-paper-sunken flex-shrink-0">
      {/* Wraps instead of truncating: in the narrower sidebar the count and the
          headline don't fit on one line, and truncating cut the count to
          "645/645 munici…". The headline drops to its own line when needed. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <div aria-hidden="true" className="w-2 h-2 bg-terra-600 flex-shrink-0" />
        <span className="text-xs text-ink-muted whitespace-nowrap">
          <span className="font-bold text-terra-700">{municipalityCount}</span>
          <span className="text-ink-muted">/{totalMunicipalities}</span>
          {' '}{tMap('stat_strip.municipalities')} <span className="font-semibold text-terra-700">{scopeUf}</span>
        </span>
        {headline !== undefined && (
          <span
            className="ml-auto text-[10px] text-terra-700 font-semibold shrink-0"
            // The catalog's tip, not the summary's `description`: that one is Portuguese only.
            title={tier && isServedScenario(scenario) ? tMap(`scenario_${scenario}_tip`) : undefined}
          >
            {format.compact(headline)} {headlineLabel}
          </span>
        )}
        {filterCount > 0 && !data && (
          <span className="ml-auto text-[10px] bg-paper text-ink font-semibold px-1.5 py-0.5 rounded-lg border border-line-strong shrink-0">
            {tMap('stat_strip.filters', { count: filterCount })}
          </span>
        )}
      </div>
      {betaMunicipalityCount > 0 && (
        <p className="mt-1 text-[9px] text-ink-muted leading-snug">
          {tMap('stat_strip.mg_beta', { count: format.number(betaMunicipalityCount) })}
        </p>
      )}
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

type SectionId = 'map-panel-analyses' | 'map-panel-shows' | 'map-panel-layers';

/**
 * The map's left window (desktop): a 320 px card floating over the map.
 * Folded, it becomes a 44 px strip at the same edge with one button per
 * section. One column, no tabs:
 *   analyses   four ready questions, each a 3×3 bivariate map;
 *   the map    which metric the choropleth paints, and how;
 *   layers     every overlay, grouped, with its source when on;
 *   footer     compare, copy the link, the data catalogue.
 * The Biomass Monitor over the map paints crops (PAM) and holds the colour
 * scale; this panel does not repeat them.
 */
export default function DesktopLeftPanel({
  selectedResidues, onResiduesChange,
  biomassType, onBiomassTypeChange,
  colorMode, onColorModeChange,
  residueBreakdownAvailable = true, availableResidueCategories,
  visualizationMode, onVisualizationModeChange,
  opacity, onOpacityChange, layers, onLayerToggle,
  municipalityCount, totalMunicipalities, betaMunicipalityCount = 0,
  onOpenExport,
  displayMetric, onDisplayMetricChange,
  scopeUf = 'SP',
  scenario = DEFAULT_MAP_SCENARIO, onScenarioChange, daltonic = false, onToggleDaltonic,
  activeAnalysis = null, onAnalysisChange, registryAnalyses = [],
  collapsed: collapsedProp, onCollapsedChange,
  brazil,
}: DesktopLeftPanelProps) {
  const t = useTranslations('Map');
  const [collapsedOwn, setCollapsedOwn] = useState(false);
  const collapsed = collapsedProp ?? collapsedOwn;
  const setCollapsed = (next: boolean | ((c: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(collapsed) : next;
    setCollapsedOwn(value);
    onCollapsedChange?.(value);
  };

  const filterCount = selectedResidues.length;
  const activeLayerCount = layers.filter(l => l.visible).length;

  // From the collapsed rail: open the panel, then, once it has rendered, bring
  // the section into view.
  const openAt = (section: SectionId) => {
    setCollapsed(false);
    window.requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView?.({ block: 'start' }));
  };

  const rail: { id: SectionId; icon: React.ReactNode; label: string; badge?: number }[] = [
    { id: 'map-panel-analyses', icon: <Grid3x3 className="h-4 w-4" aria-hidden="true" />, label: t('analyses.heading') },
    { id: 'map-panel-shows', icon: <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />, label: t('panel.shows') },
    { id: 'map-panel-layers', icon: <Layers className="h-4 w-4" aria-hidden="true" />, label: t('panels.layers'), badge: activeLayerCount > 1 ? activeLayerCount : undefined },
  ];
  // Brasil: no analyses, and the layers first, as in the open window.
  const railShown = brazil ? [rail[2], rail[1]] : rail;

  return (
    <aside
      aria-label={brazil?.title}
      className={`surface-light absolute left-3 top-3 z-[1000] hidden md:flex flex-col bg-paper rounded-xl border border-line map-card overflow-hidden ${
        collapsed ? 'w-11' : 'bottom-3 w-[320px]'
      }`}
    >
      {/* Top bar */}
      <div className={`flex items-center border-b border-line flex-shrink-0 h-12 ${collapsed ? 'justify-center' : 'px-2'}`}>
        {!collapsed && (
          <span className="text-sm font-bold text-ink truncate flex-1 px-1">
            {/* The platform's scope is São Paulo + the Minas Gerais pilot, not
                the country — the title said "Brasil" while the map showed one
                state, which read as a loading failure. */}
            {brazil
              ? brazil.title
              : t('panel.title', {
                  state: scopeUf === 'MG' ? 'Minas Gerais' : 'São Paulo', // i18n-exempt: proper nouns
                })}
          </span>
        )}
        <button
          onClick={() => setCollapsed(c => !c)}
          className={`flex h-8 w-8 items-center justify-center text-ink transition-colors duration-100 hover:bg-paper-sunken flex-shrink-0 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600 ${collapsed ? '' : 'ml-auto'}`}
          title={collapsed ? t('panel.expand') : t('panel.collapse')}
          aria-label={collapsed ? t('panel.expand') : t('panel.collapse')}
        >
          {collapsed ? <ChevronsRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" /> : <ChevronsLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />}
        </button>
      </div>

      {/* Collapsed: one icon per section */}
      {collapsed && (
        <nav aria-label={t('panel.sections_aria')} className="flex flex-col py-1">
          {railShown.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => openAt(item.id)}
              className="relative flex h-11 w-full items-center justify-center text-ink transition-colors duration-100 hover:bg-paper-sunken focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600"
              title={item.label}
              aria-label={item.label}
            >
              {item.icon}
              {item.badge && (
                <span className="absolute right-1 top-1.5 flex h-3.5 min-w-3.5 items-center justify-center bg-ink px-0.5 text-[9px] font-bold text-paper">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      )}

      {/* Expanded: one column */}
      {!collapsed && (
        <>
          {!brazil && (
            <StatStrip
              municipalityCount={municipalityCount}
              totalMunicipalities={totalMunicipalities}
              filterCount={filterCount}
              betaMunicipalityCount={betaMunicipalityCount}
              scenario={scenario}
              scopeUf={scopeUf}
            />
          )}
          <div className="flex-1 min-h-0 space-y-4 overflow-y-auto px-3 py-3">
            {!brazil && onAnalysisChange && (
              <AnalysesSection activeAnalysis={activeAnalysis} onAnalysisChange={onAnalysisChange} registry={registryAnalyses} />
            )}
            {brazil ? brazil.notice : (
            <MapShowsSection
              visualizationMode={visualizationMode} onVisualizationModeChange={onVisualizationModeChange}
              displayMetric={displayMetric} onDisplayMetricChange={onDisplayMetricChange}
              analysisActive={activeAnalysis !== null}
              t={t}
              colorMode={colorMode} onColorModeChange={onColorModeChange} scopeUf={scopeUf}
              selectedResidues={selectedResidues} onResiduesChange={onResiduesChange}
              biomassType={biomassType} onBiomassTypeChange={onBiomassTypeChange}
              scenario={scenario} onScenarioChange={onScenarioChange}
              daltonic={daltonic} onToggleDaltonic={onToggleDaltonic}
              enabledCategories={availableResidueCategories ?? (residueBreakdownAvailable ? ['agricultural', 'livestock', 'urban'] : [])}
            />
            )}
            <LayersSection
              opacity={opacity} onOpacityChange={onOpacityChange}
              layers={layers} onLayerToggle={onLayerToggle} t={t}
            />
          </div>
          {brazil && (
            <section id="map-panel-shows" aria-labelledby="map-panel-shows-h" className="shrink-0 space-y-1.5 border-t border-line px-3 py-2">
              <h2 id="map-panel-shows-h" className="text-[0.8125rem] font-bold text-ink">{t('panel.shows')}</h2>
              {brazil.controls}
            </section>
          )}
          <PanelFooter onOpenExport={onOpenExport} national={brazil !== undefined} t={t} />
        </>
      )}
    </aside>
  );
}
