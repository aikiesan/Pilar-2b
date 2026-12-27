'use client';

import React, { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Building2, Map as MapIcon, Layers, ChevronDown, ChevronUp, X } from 'lucide-react';
import { MIN_MAP_OPACITY } from '@/lib/mapOpacity';
import type { ResidueType, BiomassType, VisualizationMode } from '@/types/map';
import type { DisplayMetric, ResidueCNMatrix, ColorMode } from '@/types/geospatial';
import { DISPLAY_METRICS, METRIC_SPECS } from '@/lib/mapMetrics';
import { MAP_SCENARIOS, type MapScenarioKey } from '@/data/scenarioFactors';
import { useMetricText } from '@/hooks/useMetricText';
import { RESIDUE_META } from '@/lib/residueMeta';
import { useLayerCounts } from '@/hooks/useLayerCounts';

interface Layer {
  id: string;
  name: string;
  visible: boolean;
}

interface MobileBottomSheetProps {
  selectedResidues: ResidueType[];
  onResiduesChange: (residues: ResidueType[]) => void;
  biomassType: BiomassType;
  onBiomassTypeChange: (type: BiomassType) => void;
  visualizationMode: VisualizationMode;
  onVisualizationModeChange: (mode: VisualizationMode) => void;
  opacity: number;
  onOpacityChange: (opacity: number) => void;
  layers: Layer[];
  onLayerToggle: (layerId: string, visible: boolean) => void;
  municipalityCount: number;
  totalMunicipalities: number;
  displayMetric?: DisplayMetric;
  onDisplayMetricChange?: (metric: DisplayMetric) => void;
  cnMatrix?: ResidueCNMatrix | null;
  colorMode: ColorMode;
  onColorModeChange: (mode: ColorMode) => void;
  /** False when the current scope has no per-residue breakdown (outside SP). */
  residueBreakdownAvailable?: boolean;
  availableResidueCategories?: Array<'agricultural' | 'livestock' | 'urban'>;
  scenario: MapScenarioKey;
  onScenarioChange: (s: MapScenarioKey) => void;
  daltonic: boolean;
  onToggleDaltonic: () => void;
  /** Drives which beta colour modes exist — the C:N ones are SP-only. */
  /** The Municípios tab's content (the state's ranking); it may close the sheet, when a place is picked. */
  municipalities?: (close: () => void) => ReactNode;
  /** A tab was opened: Mapa and Municípios each say what the map paints. */
  onOpenTab?: (tab: 'filters' | 'municipalities' | 'layers') => void;
  /** The ranking left the screen, whichever way: the map stops painting it. */
  onLeaveMunicipalities?: () => void;
  /** The map paints the ranking. When something else takes the map (the Monitor's bar, another place), its sheet closes. */
  municipalitiesOn?: boolean;
  /** Open from the start, for a link to the ranking. */
  initialSheet?: 'municipalities';
  /** Goes up each time the reader picks a place. */
  picks?: number;
  scopeUf?: 'SP' | 'MG';
  /**
   * The Filters tab's content in place of the CP2B filters: the view controls of
   * Brazil and of the states and regions beyond SP and MG. `layers` are then the
   * national ones only, and the ones with nothing loaded are left out.
   */
  filters?: React.ReactNode;
}

type ActiveSheet = 'filters' | 'municipalities' | 'layers' | null;

const BIOMASS_META: { value: BiomassType }[] = [
  { value: 'total' },
  { value: 'agricultural' },
  { value: 'livestock' },
  { value: 'urban' },
];


import LayerSymbol from './LayerSymbol';
import ColorModeSelector, { buildColorModeOptions } from './ColorModeSelector';
import { useBottomBarHeight } from './mapWindowShell';

export default function MobileBottomSheet({
  selectedResidues, onResiduesChange,
  biomassType, onBiomassTypeChange, visualizationMode, onVisualizationModeChange,
  opacity, onOpacityChange, layers, onLayerToggle,
  municipalityCount, totalMunicipalities,
  displayMetric = 'biomass_tons', onDisplayMetricChange, cnMatrix,
  colorMode, onColorModeChange,
  residueBreakdownAvailable = true,
  availableResidueCategories,
  scenario, onScenarioChange, daltonic, onToggleDaltonic, scopeUf = 'SP',
  filters, municipalities, municipalitiesOn, onOpenTab, onLeaveMunicipalities, initialSheet, picks = 0,
}: MobileBottomSheetProps) {
  const t = useTranslations('Map');
  const metricText = useMetricText();
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(initialSheet ?? null);
  const [wasOn, setWasOn] = useState(municipalitiesOn);
  if (wasOn !== municipalitiesOn) {
    setWasOn(municipalitiesOn);
    if (!municipalitiesOn && activeSheet === 'municipalities') setActiveSheet(null);
  }
  // The tool sheets and the profile stand on this bar, not under it.
  const tabBarRef = useBottomBarHeight();
  const [showBiomassTypes, setShowBiomassTypes] = useState(false);
  const [showResidues, setShowResidues] = useState(false);

  const ownFilters = filters !== undefined;
  // The ranking has nothing to show when the scope brings its own filters.
  const openSheet: ActiveSheet = ownFilters && activeSheet === 'municipalities' ? null : activeSheet;
  const filterCount = ownFilters ? 0 : selectedResidues.length;
  const activeLayerCount = layers.filter(l => l.visible).length;
  // The country's index alone says which layers have nothing loaded: one small request, when the list opens.
  const { missing } = useLayerCounts('BR', [], ownFilters && openSheet === 'layers');
  const listedLayers = ownFilters ? layers.filter(l => l.visible || !missing.has(l.id)) : layers;
  const enabledCategories = availableResidueCategories ?? (
    residueBreakdownAvailable ? ['agricultural', 'livestock', 'urban'] : []
  );

  const handleResidueToggle = useCallback((residue: ResidueType) => {
    const next = selectedResidues.includes(residue)
      ? selectedResidues.filter(r => r !== residue)
      : [...selectedResidues, residue];
    onResiduesChange(next);
  }, [selectedResidues, onResiduesChange]);

  const closeSheet = () => {
    if (activeSheet === 'municipalities') onLeaveMunicipalities?.();
    setActiveSheet(null);
  };
  const sheetId = useId();
  /** Closed from inside: the focus goes back to the open tab. */
  const closeToTab = () => {
    closeSheet();
    document.getElementById(`${sheetId}-${activeSheet}`)?.focus();
  };
  // A place's card opens over the map, under this sheet: the sheet makes room for it.
  const seenPicks = useRef(picks);
  useEffect(() => {
    if (seenPicks.current === picks) return;
    seenPicks.current = picks;
    closeSheet();
  });
  const tabProps = (tab: 'filters' | 'municipalities' | 'layers') => ({
    id: `${sheetId}-${tab}`,
    type: 'button' as const,
    'aria-expanded': openSheet === tab,
    'aria-controls': sheetId,
    onClick: () => toggleSheet(tab),
  });
  const toggleSheet = (tab: 'filters' | 'municipalities' | 'layers') => {
    if (activeSheet === tab) { closeSheet(); return; }
    if (activeSheet === 'municipalities') onLeaveMunicipalities?.();
    onOpenTab?.(tab);
    setActiveSheet(tab);
  };

  // Layers arrive named in the page locale (MapComponent reads Map.layerNames).
  const getLayerName = (layer: Layer) => layer.name;

  return (
    <div
      className="surface-light fixed bottom-0 left-0 right-0 z-[1200] flex flex-col md:hidden"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !openSheet) return;
        event.stopPropagation();
        closeToTab();
      }}
    >
      {/* Content sheet — slides up when a tab is active */}
      <div
        id={sheetId}
        className={`surface-light bg-paper overflow-y-auto ${
          openSheet ? 'h-[min(60vh,32rem)] border-t border-line' : 'h-0 overflow-hidden'
        }`}
      >
        {openSheet && (
          <div key={openSheet} className="map-rise px-4 py-3 space-y-4">
            {/* Sheet header */}
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">
                {openSheet === 'filters' ? t('panels.map') : openSheet === 'municipalities' ? t('panels.municipalities') : t('panels.layers')}
              </span>
              <button
                type="button"
                onClick={closeToTab}
                aria-label={openSheet === 'filters' ? t('mobile.close_map') : openSheet === 'municipalities' ? t('mobile.close_municipalities') : t('mobile.close_layers')}
                className="flex h-11 w-11 items-center justify-center text-ink-muted hover:bg-paper-sunken"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* FILTERS CONTENT: the scope's own controls, or the CP2B filters */}
            {openSheet === 'filters' && ownFilters && filters}
            {openSheet === 'municipalities' && <div className="text-[0.8125rem] text-ink">{municipalities?.(closeSheet)}</div>}
            {openSheet === 'filters' && !ownFilters && (
              <>
                {/* Metric toggle — biomass / biogas / biomethane / bioenergy */}
                {onDisplayMetricChange && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {DISPLAY_METRICS.map((m) => {
                      const spec = METRIC_SPECS[m];
                      const active = displayMetric === m;
                      return (
                        <button
                          key={m}
                          onClick={() => onDisplayMetricChange(m)}
                          aria-pressed={active}
                          className={`pt-3 pb-2 text-xs font-semibold rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 ${
                    active
                      ? 'border-ink bg-paper-sunken text-ink'
                      : 'border-line bg-paper-raised text-ink-muted hover:border-line-strong hover:text-ink'
                  }`}
                        >
                          {metricText(m).label}
                {/* The metric's own map ramp: the control and the map agree on hue. */}
                <span aria-hidden="true" className="mx-3 mt-1.5 block h-1" style={{ background: `linear-gradient(to right, ${spec.ramp.join(',')})` }} />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Visualization mode */}
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                    {t('vizModes.label')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { value: 'choropleth' as const, label: t('vizModes.choropleth'), disabled: false },
                      { value: 'dots' as const, label: t('vizModes.dots'), disabled: false },
                      { value: 'symbols' as const, label: t('vizModes.symbols'), disabled: false },
                      { value: 'clusters' as const, label: t('vizModes.clusters'), disabled: true },
                    ] as const).map(opt => (
                      <button
                        key={opt.value}
                        onClick={() => !opt.disabled && onVisualizationModeChange(opt.value)}
                        disabled={opt.disabled}
                        className={`min-h-11 py-2.5 text-xs font-medium rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 ${
                          opt.disabled
                            ? 'bg-paper-sunken border-line text-line-strong cursor-not-allowed'
                            : visualizationMode === opt.value
                              ? 'border-ink bg-paper-sunken text-ink'
                              : 'bg-paper-raised text-ink-muted border-line hover:bg-paper-sunken'
                        }`}
                        title={opt.disabled ? 'Em desenvolvimento' : undefined}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color mode selector (for choropleth mode) */}
                {visualizationMode === 'choropleth' && (
                  <ColorModeSelector
                    label={t('colorModes.label')}
                    colorMode={colorMode}
                    onColorModeChange={onColorModeChange}
                    variant="mobile"
                    options={buildColorModeOptions(
                      displayMetric === 'biomass_tons' ? t('colorModes.biomass') : t('colorModes.biogas'),
                      t,
                      scopeUf,
                    )}
                  />
                )}

                {/* Biomass type */}
                <div>
                  <button
                    onClick={() => setShowBiomassTypes(!showBiomassTypes)}
                    className="mb-1.5 flex min-h-11 w-full items-center justify-between text-xs font-semibold text-ink-muted"
                  >
                    <span>{t('biomassTypes.label')}</span>
                    {showBiomassTypes ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showBiomassTypes && (
                    <div className="grid grid-cols-2 gap-2">
                      {BIOMASS_META.map(opt => {
                        const enabled = opt.value === 'total' || enabledCategories.includes(opt.value);
                        return <button
                          key={opt.value}
                          disabled={!enabled}
                          onClick={() => onBiomassTypeChange(opt.value)}
                          className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                            !enabled
                              ? 'cursor-not-allowed border-line bg-paper-sunken text-line-strong'
                              : biomassType === opt.value
                                ? 'bg-terra-100 border-terra-400 text-terra-800'
                                : 'bg-paper-raised border-line text-ink hover:bg-paper-sunken'
                          }`}
                        >
                          {t(`biomassTypes.${opt.value}`)}
                        </button>;
                      })}
                    </div>
                  )}
                </div>

                {/* Residue filter */}
                <div>
                  <button
                    onClick={() => setShowResidues(!showResidues)}
                    className="mb-1.5 flex min-h-11 w-full items-center justify-between text-xs font-semibold text-ink-muted"
                  >
                    <span>
                      {t('residueFilter.label')}
                      {filterCount > 0 && <span className="ml-1.5 text-terra-700">({filterCount})</span>}
                    </span>
                    {showResidues ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showResidues && (
                    <div className="space-y-3">
                      {enabledCategories.length < 3 && (
                        <p className="bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-800 ring-1 ring-amber-200">
                          ⓘ {t('mobile.mg_filters_note')}
                        </p>
                      )}
                      {filterCount > 0 && (
                        <button
                          onClick={() => onResiduesChange([])}
                          className="min-h-11 w-full bg-red-50 px-3 py-2 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-100"
                        >
                          {t('residueFilter.clearFilters')} ({filterCount})
                        </button>
                      )}
                      {(['agricultural', 'livestock', 'urban'] as const).map(cat => {
                        const categoryAvailable = enabledCategories.includes(cat);
                        const catIcon = cat === 'agricultural' ? '🌾' : cat === 'livestock' ? '🐄' : '🏙️';
                        const activeColor = cat === 'agricultural'
                          ? 'bg-terra-200 border-terra-500'
                          : cat === 'livestock'
                          ? 'bg-yellow-200 border-yellow-500'
                          : 'bg-dusk-200 border-dusk-500';
                        return (
                          <div key={cat} className={!categoryAvailable ? 'opacity-40' : ''}>
                            <div className="text-[10px] text-ink-muted font-bold mb-1.5 flex items-center gap-1">
                              {catIcon} {t(`categories.${cat}`)}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {RESIDUE_META.filter(r => r.category === cat).map(residue => {
                                const isSelected = selectedResidues.includes(residue.value);
                                return (
                                  <button
                                    key={residue.value}
                                    disabled={!categoryAvailable}
                                    onClick={() => handleResidueToggle(residue.value)}
                                    className={`flex min-h-11 items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors ${
                                      isSelected ? activeColor : 'bg-paper-raised border-line text-ink-muted hover:bg-paper-sunken'
                                    }`}
                                  >
                                    {t(`residues.${residue.value}`)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Scenario selector — analytical control, lives in the sheet
                    on mobile (not floating over the map). */}
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                    {t('scenario_label')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {MAP_SCENARIOS.map(({ key, color }) => (
                      <button
                        key={key}
                        onClick={() => onScenarioChange(key)}
                        aria-pressed={scenario === key}
                        className={`min-h-11 py-2.5 text-xs font-medium rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 ${
                          scenario === key ? 'text-white border-transparent' : 'bg-paper-raised text-ink-muted border-line hover:bg-paper-sunken'
                        }`}
                        style={scenario === key ? { backgroundColor: color } : undefined}
                      >
                        {t(`scenario_${key}`)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Accessibility — daltonic (CVD-safe) palette toggle. */}
                <div>
                  <p className="block text-xs font-semibold text-ink-muted mb-1.5">
                    {t('mobile.accessibility')}
                  </p>
                  <button
                    onClick={onToggleDaltonic}
                    aria-pressed={daltonic}
                    className={`min-h-11 w-full py-2.5 text-xs font-medium rounded-lg border transition-colors ${
                      daltonic ? 'bg-ink text-white border-transparent' : 'bg-paper-raised text-ink-muted border-line hover:bg-paper-sunken'
                    }`}
                  >
                    {t('mobile.daltonic')} {daltonic ? `· ${t('mobile.active')}` : ''}
                  </button>
                </div>
              </>
            )}

            {/* LAYERS CONTENT */}
            {openSheet === 'layers' && (
              <>
                {/* Municipality count bar: the CP2B municipalities, so SP and MG only */}
                {!ownFilters && (
                  <div className="bg-gradient-to-r from-terra-50 to-terra-50 border border-terra-200 p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-ink-muted font-medium">{t('municipalities.visible')}</span>
                      <div className="flex items-baseline gap-1">
                        <span className="text-lg font-bold text-terra-700">{municipalityCount}</span>
                        <span className="text-xs text-ink-muted">/ {totalMunicipalities}</span>
                      </div>
                    </div>
                    <div className="w-full bg-line h-2">
                      <div
                        className="h-2 w-full origin-left bg-terra-600 transition-transform duration-300 motion-reduce:transition-none"
                        style={{ transform: `scaleX(${totalMunicipalities > 0 ? municipalityCount / totalMunicipalities : 0})` }}
                      />
                    </div>
                  </div>
                )}

                {/* Opacity */}
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-2">
                    {t('opacity.label')}: {Math.round(opacity * 100)}%
                  </label>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-ink-muted">{Math.round(MIN_MAP_OPACITY * 100)}%</span>
                    <input
                      type="range" min={MIN_MAP_OPACITY} max="1" step="0.05" value={opacity}
                      aria-label={t('opacity.label')}
                      aria-valuetext={`${Math.round(opacity * 100)}%`}
                      onChange={e => onOpacityChange(parseFloat(e.target.value))}
                      className="flex-1 h-2 bg-line appearance-none cursor-pointer accent-terra-600"
                    />
                    <span className="text-xs text-ink-muted">100%</span>
                  </div>
                </div>

                {/* Layer toggles */}
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-2">
                    {t('layers.mapLayers')}
                  </label>
                  <div className="space-y-1.5">
                    {listedLayers.map(layer => (
                      <label
                        key={layer.id}
                        className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors border ${
                          layer.visible ? 'bg-dusk-50 border-dusk-200' : 'bg-paper-raised border-line hover:bg-paper-sunken'
                        }`}
                      >
                        <input
                          type="checkbox" checked={layer.visible}
                          onChange={e => onLayerToggle(layer.id, e.target.checked)}
                          className="w-4 h-4 text-terra-600"
                        />
                        <LayerSymbol id={layer.id} />
                        <span className="text-sm text-ink font-medium leading-tight">
                          {getLayerName(layer)}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Persistent tab bar — always visible */}
      <div ref={tabBarRef} data-tour="map-mobile-tabs" className="surface-light min-h-14 flex flex-shrink-0 items-stretch border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]">
        {/* Mapa */}
        <button
          {...tabProps('filters')}
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${
            openSheet === 'filters' ? 'text-terra-700 bg-terra-50' : 'text-ink-muted hover:bg-paper-sunken'
          }`}
        >
          <MapIcon className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px] font-semibold">
            {t('panels.map')}
            {filterCount > 0 && <span className="ml-1 text-terra-600">({filterCount})</span>}
          </span>
        </button>

        {/* Municípios */}
        {!ownFilters && municipalities && (
          <button
            {...tabProps('municipalities')}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors border-l border-line ${
              openSheet === 'municipalities' ? 'text-terra-700 bg-terra-50' : 'text-ink-muted hover:bg-paper-sunken'
            }`}
          >
            <Building2 className="w-5 h-5" aria-hidden="true" />
            <span className="text-[10px] font-semibold">{t('panels.municipalities')}</span>
          </button>
        )}

        {/* Camadas */}
        <button
          {...tabProps('layers')}
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors border-l border-line ${
            openSheet === 'layers' ? 'text-terra-700 bg-terra-50' : 'text-ink-muted hover:bg-paper-sunken'
          }`}
        >
          <Layers className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px] font-semibold">
            {t('panels.layers')}
            {/* SP and MG open with one layer on, the municipalities. */}
            {activeLayerCount > (ownFilters ? 0 : 1) && <span className="ml-1 text-dusk-600">({activeLayerCount})</span>}
          </span>
        </button>

      </div>
    </div>
  );
}
