/**
 * PILAR-2b V3 - Main Map Component
 * Desktop: a docked panel (DesktopLeftPanel) beside the map, the scope and the
 * search in the site header (MapTopBar), and over the map only the legend, the
 * zoom and one result card or tool window
 * Mobile: the Biomass Monitor ribbon and MobileBottomSheet, results as sheets
 * All: URL query-param state so filters can be shared/bookmarked
 */

'use client';

import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { useIsClient } from '@/hooks/useIsClient';
import { useLocale, useTranslations } from 'next-intl';
import MapTour, { MapTourButton } from './MapTour';
import { MapContainer, TileLayer, ScaleControl, ZoomControl, useMap } from 'react-leaflet';
import type { LatLngExpression } from 'leaflet';
import dynamic from 'next/dynamic';
import type { Geometry } from 'geojson';
import { CircleAlert, Loader2 } from 'lucide-react';
import type { LandAroundPoint, LandAroundRadius } from '@/lib/landAround';
import { gatherAround, gatherShareOf, narrowGather, placeOf, type GatherRadius, type GatherTake } from '@/lib/gather';
import { availableMapTools, emptyMapToolState, initialMapSearch, writeMapToolParams, type MapToolId, type SimilarWithin } from '@/lib/mapTools';
import { buildProfiles, findSimilar } from '@/lib/similarity';
import { isTruckReachData, summarizeTruckReach, type TruckLimit, type TruckSite } from '@/lib/truckReach';
import type { TruckReachState } from './TruckReachWindow';
import { useMapToolAccess } from '@/lib/mapToolAccess';
import { useGeospatialData, useCodigestionClusters, useResidueCNMatrix, useIntermediateRegionsGeoJSON, useSitingIndicators, useMunicipalityLandCover, useTruckSites, useTruckReach, useRegistryAnalyses, useRegistryAnalysis } from '@/hooks/useGeospatialData';
import { figureState, kmDecimals, landCoverFigureState, nextComparePair } from '@/lib/compare';
import { buildDots, buildSymbols } from '@/lib/magnitudeViews';
import { isAmountMetric } from '@/lib/sectorSplit';
import { CONTEXT_FILL } from './magnitudeMarks';
import { prefersReducedMotion } from '@/lib/mapMotion';
import { useFormat } from '@/hooks/useFormat';
import { LAND_COVER_SOURCE, LATEST_LAND_COVER_YEAR } from '@/lib/landCover';
import { centroidOf, haversineKm } from '@/lib/mapGeometry';
import { ANALYSES, analysisFill, classifyAnalysis, isAnalysisId } from '@/lib/mapAnalyses';
import {
  builtInView, isRegistryRef, registryId, registryResult, registryView,
  type AnalysisView, type MapAnalysisRef,
} from '@/lib/analysisRegistry';
import BivariateLegend from './BivariateLegend';
import type { CrossPicked } from './CrossWindow';
import type { FilterCriteria, BiomassType, ResidueType, VisualizationMode } from '@/types/map';
import type { MunicipalityCollection, MunicipalityFeature, DisplayMetric, CodigestionCluster } from '@/types/geospatial';
import { MAP_SCENARIOS, DEFAULT_MAP_SCENARIO, SERVED_SOURCE_TIER, applyScenarioToProps, isServedScenario, type MapScenarioKey } from '@/data/scenarioFactors';
import { getMetricSpec, computeAdaptiveBreaks } from '@/lib/mapMetrics';
import { DEFAULT_MAP_OPACITY } from '@/lib/mapOpacity';
import { metricWithData, paintedTotal, residuesWithoutData } from '@/lib/paintedTotal';
import { useMapPalette } from '@/hooks/useMapPalette';
import { useCvdPalette } from '@/hooks/useCvdPalette';
import { cropClassColors, cropFillFor } from '@/lib/cropClasses';
import { CHANGE_COLORS, changeFillFor, nextYear } from '@/lib/monitorYears';
import { MonitorTopCard } from './MonitorCards';
import { CompareCard, MunicipalityCard } from './MunicipalityCards';
import ProjectCard from './ProjectCard';
import RankingPanel, { type RankingPanelProps } from './RankingPanel';
import { rankContext, rankMunicipalities, type RankedMunicipality, type RankingMeasure } from '@/lib/ranking';
import { SPLIT_SECTORS, type SplitSector } from '@/lib/sectorSplit';
import { calculatorHref, RESIDUE_ACTIVITY } from '@/lib/profileEnergy';
import type { MunicipalityProfile } from '@/lib/municipalityProfile';
import { geometryContains } from '@/lib/dotDensity';
import { useAmount } from './useAmount';
import { useMonitorYears, useYearPlayer, type YearsOf } from './useMonitorYears';
import { CN_LEGEND_ROWS } from '@/lib/cnScale';
import { useTypologyProfiles } from '@/hooks/useTypologyProfiles';
import { useBetaAccess } from '@/lib/betaAccess';
import {
  TIPOLOGIA_COLORS, REGIME_COLORS, TIPOLOGIA_ORDER, REGIME_ORDER,
  TIPOLOGIA_KEY, REGIME_KEY,
} from '@/lib/typologyScale';
import type { Messages } from '@/types/i18n';
import { getBiomethaneScenarioValue, hasAnySelectedResidue } from '@/lib/mapValues';
import { BASEMAPS, DEFAULT_BASEMAP, type BasemapId } from '@/data/basemaps';
import { DATA_EXPORT_ENABLED, MAP_ANALYSES_ENABLED } from '@/lib/featureFlags';
import {
  isSaoPaulo,
  isMinasGerais,
  isPublicMapMunicipality,
  MG_BETA_LAYER_ID,
  SP_MUNICIPALITY_COUNT,
  MG_MUNICIPALITY_COUNT,
} from '@/lib/mapScope';
import { type ColorMode } from '@/types/geospatial';
import type { InfrastructureLayerStatus } from './InfrastructureLayer';
import { BRAZIL_LAYER_IDS, hasSymbolKey, NATIONAL_INFRA_LAYERS } from '@/lib/mapLayers';
import {
  BRAZIL_STATES,
  SAO_PAULO_UF,
  SCOPE_BRAZIL,
  getState,
  hasBiogas,
  inScope,
  isRegion,
  placeOfScope,
  scopeView,
  statesOf,
  ufOf,
  type MapScope,
} from '@/data/brazilStates';
import NotCalculated from './NotCalculated';
import PlaceBar from './PlaceBar';
import PlaceSheet from './PlaceSheet';
import { useTopRowClearance } from './mapWindowShell';
import MapLegend from './MapLegend';
import MapLoadingSkeleton from './MapLoadingSkeleton';
import { useMinWidth } from './useMinWidth';
import MapInfoWindow, { PROFILE_TITLE_ID } from './MapInfoWindow';
import { DOCK_WIDTH_CLASS, type MapPanelTab } from './MapDock';
import MapLegendDock, { LEGEND_CLEAR } from './MapLegendDock';
import MapTopBar from './MapTopBar';
import type { MonitorSource } from './SourcesPanel';
import StateNote from '@/features/monitor/components/StateNote';
import { BiogasResult, CropResult, FeedstockResult } from './PlaceResult';
import { matchesMunicipality, searchMunicipalities, ufAbbreviation } from '@/lib/municipalitySearch';
import { MONITOR_ENABLED } from '@/features/monitor/flags';
import { MONITOR_PARAMS, serializeState } from '@/features/monitor/lib/state';
import { CLASS_COLOR, classKeys } from '@/features/monitor/lib/classes';
import { BBP_LAYER_CLASS } from '@/features/monitor/components/BbpBiomassLayer';
import BbpLegend from '@/features/monitor/components/BbpLegend';
import SidePanel from '@/features/monitor/components/SidePanel';
import { MG_DISABLED_RESIDUES, readMapLink, registryRefOf, sanitizeResiduesForScope } from './mapLink';
import { CP2B_LINK_PARAMS, scopeParamValue } from './mapScopeParam';
import { flyMapTo } from '@/lib/mapFlight';
import { useBrazilView } from './useBrazilView';
import { cropState, useCropMap, type CropPick } from './useCropMap';
import { MONITOR_SOURCE } from './MonitorControls';
import { useFeedstockView, type FeedstockPick } from './useFeedstockView';
import { useHeldPaint } from './useHeldPaint';
import type { MonitorState } from '@/features/monitor/lib/state';
import FeedstockPanel from './FeedstockPanel';
import { feedstockSource, feedstockUnit, isFeedstock, type FeedstockVariable } from '@/lib/feedstock';
import type { FeedstockMapResponse } from '@/features/monitor/api/types';
import type { AreaProps } from '@/features/monitor/api/types';
import BiomassMonitorBar from './BiomassMonitorBar';
import CropLegend, { ChangeLegend } from './CropLegend';
import { cropKey } from '@/features/monitor/lib/keys';
import 'leaflet/dist/leaflet.css';
import '@/lib/leafletConfig';

const MAP_CONTAINER_STYLE = { height: '100%', width: '100%' } as const;

const NO_YEARS: readonly number[] = [];
/** Projeto's choices before the reader makes any. */
const NEW_PLANT = emptyMapToolState().gather;
const NO_ROWS: readonly RankedMunicipality[] = [];
type ProfileResidues = MunicipalityProfile['residues'];
/** What the result slot takes of the map's right side: right-3 + its width + 12 px, for the card and for the profile or a tool window. */
const CARD_CLEAR = 280;
const SLOT_CLEAR = 364;

// Recenters the Leaflet map when the scope (SP / state / Brazil) changes.
// MapContainer's `center`/`zoom` props apply only on mount, so scope changes
// need an imperative flyTo via the map instance.
/** Frames the place when it changes, and again when `trip` does (Back to a whole place the reader had left for one of its cities). */
function ScopeViewController({ center, zoom, trip }: { center: [number, number]; zoom: number; trip: number }) {
  const map = useMap();
  useEffect(() => {
    // Phone screens need more geographic context than the desktop canvas.
    // Start one level wider so the first gesture can be a pan, not an escape.
    const isMobile = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(max-width: 767px)').matches;

    // Guard the flyTo. In a viewport short enough for the map container to lay
    // out at zero height, Leaflet's zoom interpolation divides by a zero-sized
    // bounds and hands back (NaN, NaN) — which throws "Invalid LatLng object"
    // out of an effect and takes the whole page to the ErrorBoundary. Skipping
    // the animation leaves the map at its mount center, which is already the
    // right place; the next real resize re-runs this effect.
    if (!Number.isFinite(center[0]) || !Number.isFinite(center[1]) || !Number.isFinite(zoom)) return;
    // getSize is absent from lightweight useMap test doubles, so probe for it
    // rather than assume it: a missing size check should skip the guard, not
    // throw out of the effect.
    const size = typeof map.getSize === 'function' ? map.getSize() : null;
    if (size && (size.x === 0 || size.y === 0)) return;

    const target = isMobile ? Math.max(zoom - 1, 3) : zoom;
    if (prefersReducedMotion()) map.setView(center, target, { animate: false });
    else flyMapTo(map, center, target, 0.6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center[0], center[1], zoom, trip]);
  return null;
}

/**
 * Calls back on every click the map itself receives, with its DOM event. A
 * click on a municipality reaches the map too, after the shape's own handler,
 * with the same DOM event; the caller compares the two.
 */
function BackgroundClick({ onClick }: { onClick: (domEvent: Event | undefined) => void }) {
  const latest = useRef(onClick);
  useEffect(() => {
    latest.current = onClick;
  });
  const map = useMap();
  useEffect(() => {
    // Lightweight test doubles of the map have no event API.
    if (typeof map.on !== 'function') return;
    const handler = (event: { originalEvent?: Event }) => latest.current(event.originalEvent);
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [map]);
  return null;
}

/**
 * Leaflet 1.9 resizes the map only with the window. The left panel folding,
 * a sheet opening or the layout reflowing changed the container's size behind
 * its back: tiles went missing at the new edge until the next window resize.
 * This tells it on every container resize, once per frame, and keeps the
 * same place at the centre: the panel folding gives the map room, it does not
 * move what the reader was looking at.
 */
function MapResizeWatcher() {
  const map = useMap();
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || typeof map.getContainer !== 'function') return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize({ pan: true, animate: false }));
    });
    observer.observe(map.getContainer());
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);
  return null;
}

// Creates a dedicated Leaflet pane so infrastructure (pipelines, highways,
// plants, substations, protected areas…) draws ABOVE the municipality
// choropleth. That choropleth is a canvas in the default overlayPane (z 400) and
// infra lines/polygons are SVG in the same pane, so without a higher pane they
// were buried under the fill. z 450 clears the choropleth; markers keep their
// own higher pane, so points stay on top of the infra lines too.
function InfraPane() {
  const map = useMap();
  useEffect(() => {
    if (!map.getPane('infrastructure')) {
      const p = map.createPane('infrastructure');
      p.style.zIndex = '450';
      // The pane itself never catches the pointer: its interactive lines and
      // markers turn it back on for themselves (leaflet-interactive), and every
      // other click reaches the municipality underneath.
      p.style.pointerEvents = 'none';
    }
  }, [map]);
  return null;
}

// Place names drawn ABOVE the choropleth, infrastructure and the highlight
// outline (460), below markers (600): the base tiles' own names sit under the
// municipality fill and can't be read once it is on. The pane never catches
// the pointer, so clicks still reach the municipality underneath. Made during
// render so it exists before the TileLayer child adds itself to it.
const LABELS_PANE = 'basemap-labels';
function BasemapLabels({ url, maxZoom }: { url: string; maxZoom: number }) {
  const map = useMap();
  useMemo(() => {
    if (!map.getPane(LABELS_PANE)) {
      const p = map.createPane(LABELS_PANE);
      p.style.zIndex = '470';
      p.style.pointerEvents = 'none';
    }
  }, [map]);
  return <TileLayer key={url} url={url} maxZoom={maxZoom} pane={LABELS_PANE} />;
}

// Dynamically import components to avoid SSR issues
const MunicipalityLayer = dynamic(() => import('./MunicipalityLayer'), { ssr: false });
const InfrastructureLayer = dynamic(() => import('./InfrastructureLayer'), { ssr: false });
const DotDensityLayer = dynamic(() => import('./DotDensityLayer'), { ssr: false });
const MapBiomasLayer = dynamic(() => import('./MapBiomasLayer'), { ssr: false });
const MapBiomasLegend = dynamic(() => import('./MapBiomasLegend'), { ssr: false });
const BiomassLayerLegend = dynamic(() => import('./BiomassLayerLegend'), { ssr: false });
const MagnitudeLegend = dynamic(() => import('./MagnitudeLegend'), { ssr: false });
const MobileBottomSheet = dynamic(() => import('./MobileBottomSheet'), { ssr: false });

// Desktop left panel (replaces bottom drawer with compact vertical control)
const DesktopLeftPanel = dynamic(() => import('./DesktopLeftPanel'), { ssr: false });

// Map chrome overlays (basemap switcher + compass)
const BasemapControl = dynamic(() => import('./BasemapControl'), { ssr: false });
const MunicipalityHighlight = dynamic(() => import('./MunicipalityHighlight'), { ssr: false });
const MapPresence = dynamic(() => import('./MapPresence'), { ssr: false });

// The click tools: the Tools menu, and Land around's circle and window.
const MapToolsMenu = dynamic(() => import('./MapToolsMenu'), { ssr: false });
const LandAroundLayer = dynamic(() => import('./LandAroundLayer'), { ssr: false });
const CompareLayer = dynamic(() => import('./CompareLayer'), { ssr: false });
const Compare = dynamic(() => import('./CompareWindow'), { ssr: false });
const CrossWindow = dynamic(() => import('./CrossWindow'), { ssr: false });
const LandAround = dynamic(() => import('./LandAroundWindow'), { ssr: false });
const GatherLayer = dynamic(() => import('./GatherLayer'), { ssr: false });
const GatherWindow = dynamic(() => import('./GatherWindow'), { ssr: false });
const SimilarLayer = dynamic(() => import('./SimilarLayer'), { ssr: false });
const SimilarWindow = dynamic(() => import('./SimilarWindow'), { ssr: false });
const TruckReachLayer = dynamic(() => import('./TruckReachLayer'), { ssr: false });
const TruckReachWindow = dynamic(() => import('./TruckReachWindow'), { ssr: false });

// Profile + Tooltip overlays
const MunicipalityProfilePanel = dynamic(() => import('./MunicipalityProfilePanel'), { ssr: false });
const EnhancedTooltip = dynamic(() => import('./EnhancedTooltip'), { ssr: false });

// Modals
const ExportControl = dynamic(() => import('./ExportControl'), { ssr: false });

// Visualization layers
const SectorSymbolLayer = dynamic(() => import('./SectorSymbolLayer'), { ssr: false });

// Co-digestion clustering layers
const CodigestionClusterLayer = dynamic(() => import('./CodigestionClusterLayer'), { ssr: false });
const CodigestionDetailPanel = dynamic(() => import('./CodigestionDetailPanel'), { ssr: false });
const CnChoroLayer = dynamic(() => import('./CnChoroLayer'), { ssr: false });
const TypologyChoroLayer = dynamic(() => import('./TypologyChoroLayer'), { ssr: false });
const IntermediateRegionBoundaryLayer = dynamic(
  () => import('./IntermediateRegionBoundaryLayer'),
  { ssr: false }
);
const IntermediateRegionsMapLayer = dynamic(
  () => import('./IntermediateRegionsMapLayer'),
  { ssr: false }
);

// The Brazil scope: the bbp biomass layer (features/monitor) and its left window.
const BbpBiomassLayer = dynamic(() => import('@/features/monitor/components/BbpBiomassLayer'), { ssr: false });
const BrazilControls = dynamic(() => import('./BrazilLeftPanel').then((m) => m.BrazilControls), { ssr: false });
const BrazilNotice = dynamic(() => import('./BrazilLeftPanel').then((m) => m.BrazilNotice), { ssr: false });

/** The share of a phone's map the place sheet covers (PHONE_SHEET_SHARE in MunicipalityHighlight, kept lazy there). */
const BRAZIL_SHEET_SHARE = 0.55;

/** The Monitor's ramps, for the phones' legend chip (the same five classes as the legend). */
const rampOf = (unit: Parameters<typeof classKeys>[0]) => `linear-gradient(to right, ${classKeys(unit).map((key) => CLASS_COLOR[key]).join(',')})`;
const BBP_RAMP = rampOf('ha');
const RATIO_RAMP = rampOf('1');

// Which scope the link opens in (SP, the MG pilot, or Brazil while the Monitor's
// switch is on; old CP2B links keep opening SP): see mapScopeParam.ts.

type MapLayerId = keyof Messages['Map']['layerNames'];

interface MapLayerState {
  id: MapLayerId;
  visible: boolean;
}

// Snake_case ids are national PostGIS layers (migration 023, MapBiomas 10.1);
// hyphenated ids are the remaining São Paulo shapefile layers. The national
// layers supersede their SP counterparts (they cover SP too — e.g. 51 of the
// 543 biogas plants are in SP), so the SP versions of plants/substations/
// transmission/pipelines are retired here rather than listed twice.
// ETEs and highways stay SP-only: there is no national equivalent loaded yet.
const INITIAL_LAYERS: MapLayerState[] = [
  { id: 'municipalities', visible: true },
  // São Paulo is the canonical scope and the first thing a visitor should see, so the
  // Minas Gerais pilot starts hidden. Users opt into it from the layer panel.
  { id: MG_BETA_LAYER_ID, visible: false },
  { id: 'intermediate-regions', visible: false },
  { id: 'mapbiomas', visible: false },
  { id: 'biogas_plant', visible: false },
  { id: 'ethanol_plant', visible: false },
  { id: 'biomass_thermal_plant', visible: false },
  { id: 'biodiesel_plant', visible: false },
  { id: 'slaughterhouse', visible: false },
  { id: 'substation', visible: false },
  { id: 'transmission_line', visible: false },
  { id: 'gas_pipeline_transport', visible: false },
  { id: 'gas_pipeline_distribution', visible: false },
  { id: 'gas_delivery_point', visible: false },
  { id: 'compression_station', visible: false },
  { id: 'gas_processing_unit', visible: false },
  { id: 'gas_pipeline_outflow', visible: false },
  { id: 'protected_area_state', visible: false },
  { id: 'indigenous_territory', visible: false },
  { id: 'settlement', visible: false },
  { id: 'highway_state', visible: false },
  { id: 'highway_federal', visible: false },
  { id: 'etes', visible: false },
  { id: 'railways', visible: false },
];

const CP2B_BASE_LAYER_IDS = new Set<string>(['municipalities', MG_BETA_LAYER_ID]);

/** Truck reach shows the gas pipelines its routes run to. */
const TRUCK_CONTEXT_LAYERS: readonly string[] = ['gas_pipeline_transport', 'gas_pipeline_distribution'];
const NO_TRUCK_SITES: readonly TruckSite[] = [];
interface MapComponentProps {
  activeFilters?: FilterCriteria;
  biomassType?: BiomassType;
  onBiomassTypeChange?: (type: BiomassType) => void;
  opacity?: number;
  onOpacityChange?: (opacity: number) => void;
  /** A municipality (name or IBGE code) to select once the map loads. */
  searchQuery?: string;
}

/**
 * A new entry for Back to return from: a place changed, or a municipality picked in the search. It starts as a
 * copy of the address, so what is written next (always with replaceState) goes to it and the entry before keeps
 * its view. The router adds its own state to the entry.
 */
const newHistoryEntry = () => window.history.pushState(null, '', `${window.location.pathname}${window.location.search}`);

export default function MapComponent({
  activeFilters,
  biomassType: propBiomassType = 'total',
  onBiomassTypeChange,
  opacity: propOpacity = DEFAULT_MAP_OPACITY,
  onOpacityChange,
  searchQuery: propSearchQuery = '',
}: MapComponentProps = {}) {
  const t = useTranslations('Map');
  const tCompare = useTranslations('Map.compare');
  const tCommon = useTranslations('common');
  const tAnalyses = useTranslations('Map.analyses');
  const viewLocale = useLocale() === 'en' ? 'en' : 'pt-BR';

  // Backend typology/regime values are identifiers; show their catalog label.
  const typologyLabel = (isTypology: boolean, value: string): string => {
    if (isTypology) {
      const key = TIPOLOGIA_KEY[value];
      return key ? t(`typology.classes.${key}`) : value;
    }
    const key = REGIME_KEY[value];
    return key ? t(`typology.regime.${key}`) : value;
  };

  // ── URL state sync (client-only, safe since ssr:false) ─────────────────────
  // The link the map opens with, read once from the router, not from
  // window.location: on a client-side navigation (back from sign-in, a link in
  // the header) this renders before the browser's address changes, so
  // window.location still holds the previous page's query. Reading that, the
  // map found no tool and its URL sync then wrote the bare /map back.
  const routeSearch = useSearchParams();
  const [initialSearch] = useState(() => initialMapSearch(routeSearch));
  const [openedWith] = useState(() => readMapLink(initialSearch, { type: propBiomassType, pick: propSearchQuery }));
  const [scope, setScope] = useState<MapScope>(openedWith.scope);
  // Which view: the CP2B map where the biogas potential is calculated (SP and MG); everywhere else only the
  // Monitor (bz), whose layer comes from the Monitor API, with every CP2B request off.
  const monitorOnly = !hasBiogas(scope);
  // Which place: the country, whose Monitor has levels and preliminary years to choose, or ...
  const country = scope === SCOPE_BRAZIL;
  /** ... one state ("PR") or region ("sul"); undefined in Brasil. The Monitor's classes and the layers follow it. */
  const place = placeOfScope(scope);
  /** The state whose CP2B map is on. */
  const biogasUf = monitorOnly ? undefined : scope === '31' ? 'MG' : 'SP';
  // A map opened on the Monitor stays on screen while SP's collection loads on the first switch.
  const [openedOnMonitor] = useState(monitorOnly);
  const { data, loading, error } = useGeospatialData(!monitorOnly);
  // The Monitor's years, in every scope: the change between the first and the last on the map, or the years playing.
  const [changeOn, setChangeOn] = useState(openedWith.change);
  const [playing, setPlaying] = useState(false);
  const [rankingOn, setRankingOn] = useState(openedWith.ranking);
  const [activeTool, setActiveTool] = useState<MapToolId | null>(openedWith.tool);
  const yearMotion = { change: changeOn, playing };
  const bz = useBrazilView(monitorOnly, initialSearch, yearMotion, scope);
  // The Biomass Monitor bar in SP and MG: no crop (the biogas view) until one is picked; nothing
  // is asked of the Monitor before that. Brasil binds the bar to its own view (bz).
  const cropMap = useCropMap(MONITOR_ENABLED && !monitorOnly, initialSearch, biogasUf, yearMotion);
  // Herds, aquaculture and urban waste (PPM, SNIS): national data, so one pick serves every scope and
  // survives a switch. It paints in place of a crop; the two never show together.
  const feed = useFeedstockView(MONITOR_ENABLED, initialSearch, place, yearMotion);
  const cropView = monitorOnly ? bz : cropMap;
  const pickedView: YearsOf | null = feed.active
    ? { release: null, data: feed.data, first: feed.first, latest: feed.latest, years: feed.years, preliminaryYears: NO_YEARS }
    : monitorOnly || cropMap.active
      ? (({ values, release, years, preliminaryYears }) => ({ release, data: values.held ? undefined : values.data, first: values.first, latest: values.latest, years, preliminaryYears }))(cropView)
      : null;
  // What is on the map: the pick, or the one before it until the pick can take its place. The controls name
  // the pick; colours, legend, cards and labels all read this view.
  const { view: monitorView, holding } = useHeldPaint(pickedView, {
    place: scope,
    level: monitorOnly && !feed.active ? bz.state.level : 'municipality',
    shown: monitorOnly || !(rankingOn || activeTool === 'gather'),
    failed: Boolean(feed.active ? feed.error : cropView.values.error ?? (monitorOnly ? bz.releases.error ?? bz.crops.error : cropMap.error)),
    changeLoading: feed.active ? feed.changeLoading : cropView.values.changeLoading,
  });
  const paintedMap = monitorView?.data;
  const paintedCrop = paintedMap && 'crop' in paintedMap ? paintedMap : undefined;
  const paintedFeed = paintedMap && 'variable' in paintedMap && isFeedstock(paintedMap.variable) ? (paintedMap as FeedstockMapResponse & { variable: FeedstockVariable }) : undefined;
  /** A feedstock is on the map, or about to be with nothing held in its place. */
  const feedShown = holding ? paintedFeed !== undefined : feed.active;
  const feedShownPick: FeedstockPick = holding ? { variable: paintedFeed?.variable ?? null, year: paintedFeed?.year ?? null } : feed.pick;
  /** A Monitor state as the crop on the map has it. */
  const asPainted = <S extends MonitorState>(state: S): S =>
    holding && paintedCrop ? { ...state, crop: paintedCrop.crop, qty: paintedCrop.metric, source: paintedCrop.source, year: paintedCrop.year } : state;
  const monitorYears = useMonitorYears(monitorView, place, changeOn);
  const yearOn = feed.active ? feed.pick.year : monitorOnly ? bz.state.year : cropMap.pick.year;
  const showYear = (year: number) => (feed.active ? feed.set({ year }) : monitorOnly ? bz.update({ year }) : cropMap.update({ year }));
  useYearPlayer({
    playing,
    settled: !holding && (feed.active ? feed.data?.year === yearOn : cropView.values.settled),
    year: yearOn,
    next: nextYear(monitorYears.bars, yearOn),
    onYear: showYear,
    onStop: () => setPlaying(false),
  });
  // They play from the first bar; anything else the reader does with the Monitor stops them.
  const playYears = (on: boolean) => {
    const from = nextYear(monitorYears.bars, 0);
    if (on && from !== null) showYear(from);
    setPlaying(on);
  };
  const showChange = (on: boolean) => {
    setPlaying(false);
    setChangeOn(on);
  };
  // A ratio has no change to show, and does not leave one waiting for the next source.
  if (changeOn && !feed.active && (monitorOnly ? bz.state.source : cropMap.pick.source) === 'ratio') setChangeOn(false);
  const monitorActive = monitorView !== null;
  useEffect(() => {
    if (!MONITOR_ENABLED) return;
    const params = new URLSearchParams(window.location.search);
    if ((params.get('change') === '1') === (changeOn && monitorActive)) return;
    if (changeOn && monitorActive) params.set('change', '1');
    else params.delete('change');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [changeOn, monitorActive]);
  const clearCropOnly = cropMap.clear;
  const { clear: clearFeed, chosen: feedChosen } = feed;
  const clearCrop = useCallback(() => {
    clearCropOnly();
    clearFeed();
  }, [clearCropOnly, clearFeed]);
  // An old link that opened SP or MG only through its CP2B parameters names its scope now: those parameters
  // leave the URL later (closing a profile drops `m`, closing a tool drops `tool`), and a bare /map opens Brazil.
  // A Brazil link that also carries CP2B parameters (scope=br&mode=…) drops them: they stay in memory
  // for the way back to SP, as after a switch, but a Brazil link carries no CP2B view.
  useEffect(() => {
    if (!MONITOR_ENABLED || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const before = params.toString();
    if (openedOnMonitor) {
      CP2B_LINK_PARAMS.forEach((key) => params.delete(key));
      // The Monitor's own parameter for the pick is `area`: a state's old link by `m` is read into it (useBrazilView).
      const m = params.get('m');
      if (m !== null && openedWith.scope !== SCOPE_BRAZIL) {
        params.delete('m');
        if (!params.has('area')) params.set('area', m);
      }
    }
    if (!params.get('scope')) params.set('scope', scopeParamValue(openedWith.scope));
    if (params.toString() === before) return;
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
    // Once, on mount: the scope the link opened in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // visualizationMode must be declared before useCodigestionClusters uses it
  const [vizPick, setVisualizationMode] = useState<VisualizationMode>(openedWith.mode);

  const { data: clusterData, loading: clusterLoading } = useCodigestionClusters({
    radiusKm: 30,
    minBiomass: 1000,
    enabled: vizPick === 'clusters' && !monitorOnly,
  });
  const { data: cnMatrix } = useResidueCNMatrix(!monitorOnly);
  // Separate state so we can pass it to the hook before visibleLayerIds is computed
  const [intermediateRegionsEnabled, setIntermediateRegionsEnabled] = useState(false);
  const { data: intermediateRegionsGeoJSON } = useIntermediateRegionsGeoJSON({
    enrich: true,
    enabled: intermediateRegionsEnabled && !monitorOnly,
  });
  const isMounted = useIsClient();

  // Local state (authoritative)
  const [residuesPick, setSelectedResidues] = useState<ResidueType[]>(openedWith.residues);
  const [typePick, setBiomassType] = useState<BiomassType>(openedWith.type);
  // A municipality to select as soon as the data is in: from the URL or the caller.
  const pendingPick = useRef<string | null>(openedWith.pick);
  /** Times Back or Forward put a view back, and those of them to a whole place from one of its municipalities. */
  const [trips, setTrips] = useState(0);
  const [wholePlaceTrips, setWholePlaceTrips] = useState(0);
  // Bumped when the view should frame the selection (search, URL), not on a click.
  const [fitKey, setFitKey] = useState(0);
  const [opacity, setOpacity] = useState<number>(propOpacity);
  const [metricPick, setDisplayMetric] = useState<DisplayMetric>(openedWith.metric);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [showClusterPanel, setShowClusterPanel] = useState(false);
  const [colorMode, setColorMode] = useState<ColorMode>('biogas');
  const [mapScenario, setMapScenario] = useState<MapScenarioKey>(DEFAULT_MAP_SCENARIO);
  // Basemap tile source (Mapa / Satélite / Terreno / Light).
  const [basemap, setBasemap] = useState<BasemapId>(DEFAULT_BASEMAP);
  // The docked panel (md up): it takes its own space beside the map. Until the reader folds or
  // opens it, it starts folded where it would leave the map less than about 600 px.
  const [panelFoldedPick, setPanelFoldedPick] = useState<boolean | null>(null);
  // It opens on the tab of what the link shows: the Monitor (always in Brasil), an analysis, or the potential.
  // The Municípios tab's ranking, over the map: ?view=municipalities, and ?by= for one origin.
  const [rankBy, setRankBy] = useState<RankingMeasure>(openedWith.rankBy);
  const [panelTab, setPanelTab] = useState<MapPanelTab>(openedWith.tab);
  // The years play only while the Monitor's tab shows the view they started on: anything that takes it
  // away (another tab, another scope, the ranking on phones, a cleared crop) or draws it otherwise (Brasil's level, its
  // preliminary years) ends them for good.
  const stage = [scope, panelTab, rankingOn, monitorActive, monitorOnly && bz.state.level, monitorOnly && bz.state.prelim].join();
  const [playedOn, setPlayedOn] = useState(stage);
  if (playedOn !== stage) {
    setPlayedOn(stage);
    setPlaying(false);
  }
  const [legendOpen, setLegendOpen] = useState(true);
  const desktop = useMinWidth(768);
  const roomy = useMinWidth(1024);
  const panelFolded = panelFoldedPick ?? (desktop && !roomy);
  // SP and MG ask the Monitor for nothing until its tab is on screen (or a link names a crop).
  const { open: openCropMap, pick: cropPick, active: cropOn } = cropMap;
  useEffect(() => {
    if (desktop && !panelFolded && !monitorOnly && panelTab === 'monitor') openCropMap();
  }, [desktop, panelFolded, monitorOnly, panelTab, openCropMap]);
  // The bivariate analysis painting the map, if any (?a=<id>). Any other map
  // choice (metric, mode, theme, filter) ends it: the two never mix.
  const [activeAnalysis, setActiveAnalysis] = useState<MapAnalysisRef | null>(openedWith.analysis);
  // A registry link that is malformed, or that this account may not see: the
  // map opens with no analysis and the Cruzar window says so, the same words
  // either way, so a link does not tell a hidden analysis from a missing one.
  // The registry link as asked for (well-formed only). A visitor who is not
  // signed in gets a 404 for it and the analysis is cleared, yet the login
  // link must still bring it back once the account may see it.
  const [requestedRegistryRef] = useState<MapAnalysisRef | null>(() => registryRefOf(openedWith));
  const [registryUnavailable, setRegistryUnavailable] = useState(openedWith.registry && openedWith.analysis === null);
  // While the analyses are held back, drop an old ?a= so the URL matches the
  // plain map it opened (and a shared link does not carry it on).
  useEffect(() => {
    if (MAP_ANALYSES_ENABLED || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('a') || params.get('tool') === 'cross' || params.get('a')?.startsWith('r:')) return;
    params.delete('a');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, []);

  // Preserve valid MG sector/metric bookmarks while removing residue keys that
  // are visibly disabled for the pilot. Without this, a stale URL could count
  // pruning/sewage/aquaculture as active filters even though the user could not
  // deselect them in the disabled controls.
  useEffect(() => {
    if (!openedWith.residuesDropped || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (openedWith.residues.length > 0) params.set('r', openedWith.residues.join(','));
    else params.delete('r');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [openedWith]);

  // Daltonic (colour-vision-deficiency) mode: swaps the choropleth ramp for a
  // CVD-safe single-hue palette. Persisted in localStorage like the theme.
  const [daltonic, setDaltonic] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('pilar2b-daltonic') === 'true') setDaltonic(true);
    } catch {
      /* localStorage unavailable (SSR / privacy mode) */
    }
  }, []);
  const toggleDaltonic = () => {
    setDaltonic((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pilar2b-daltonic', String(next));
      } catch {
        /* ignore persist failure */
      }
      return next;
    });
  };

  const hasBetaAccess = useBetaAccess();
  // Beta layers are 401-gated server-side, so never fire the request without
  // a token — it would be a guaranteed failure on every public page view.
  // One source for all three beta modes. C:N used to come from its own endpoint,
  // which serves the arithmetic mean; the typology rows carry `cn_harm`, the
  // N-additive value the dossier declares, so the map reads that instead.
  const isTypologyMode = colorMode === 'tipologia' || colorMode === 'regime';
  const isCnMode = colorMode === 'cn_profile';
  const { typologyMap, isLoading: typologyLoading } =
    useTypologyProfiles(hasBetaAccess && (isTypologyMode || isCnMode) && !monitorOnly);

  // SP only — MG rows carry a null cn_harm and are simply absent here, which the
  // layer paints as no-data rather than as a value.
  const cnByIbge = useMemo(() => {
    const out: Record<string, number> = {};
    Object.values(typologyMap).forEach((row) => {
      if (row.cn_harm != null) out[String(row.ibge_code)] = row.cn_harm;
    });
    return out;
  }, [typologyMap]);
  // Clicking a legend class isolates it; clicking again clears.
  const [highlightClass, setHighlightClass] = useState<string | null>(null);
  // Tipologia and regime label sets are disjoint, so a filter carried across a
  // mode switch matches nothing and dims every polygon — the map goes blank
  // with only the "show all classes" link to explain it. Drop it on any change.
  useEffect(() => {
    setHighlightClass(null);
  }, [colorMode]);

  // The C:N modes exist only where cn_harm does, which is São Paulo. Switching
  // scope to Minas while one of them is active removed it from the selector but
  // left it selected: the map painted nothing and a stale legend stayed behind.
  // Fall back to the metric everyone has.
  useEffect(() => {
    if (scope === '31' && (colorMode === 'cn_profile' || colorMode === 'regime')) {
      setColorMode('biogas');
    }
  }, [scope, colorMode]);

  const { center: mapCenter, zoom: mapZoom } = scopeView(scope);
  const availableResidueCategories: Array<'agricultural' | 'livestock' | 'urban'> =
    scope === SAO_PAULO_UF || scope === '31'
      ? ['agricultural', 'livestock', 'urban']
      : [];
  const residueBreakdownAvailable = availableResidueCategories.length > 0;

  // ── Enhanced interaction state (Phase 2+3) ────────────────────────────────
  const [selectedMunicipality, setSelectedMunicipality] = useState<MunicipalityFeature | null>(null);
  const [hoveredMunicipality, setHoveredMunicipality] = useState<MunicipalityFeature | null>(null);

  // ── Click tools (lib/mapTools.ts) ─────────────────────────────────────────
  // One tool open at a time, kept in the URL (?tool=..), so a shared link
  // opens it. Anyone can open a tool; useMapToolAccess decides whether its
  // clicks do anything, and the tool's window says what is needed.
  const toolAccess = useMapToolAccess();
  const toolsOnOffer = useMemo(() => availableMapTools(), []);
  // The tools' picks of the link in view: the one the page opened with, or the entry Back or Forward put back.
  const [linkTools, setLinkTools] = useState(openedWith.tools);
  // ── What Municípios and Projeto paint ────────────────────────────────────
  // Both read the map's biomethane, so while either is open (md up) the map paints that, whatever
  // Potencial or the Monitor had on it; their choices wait in the state below and come back after.
  const gatherOpen = activeTool === 'gather';
  // Phones keep Reunir's own window and colours; the ranking is a tab of their bottom bar.
  const biomethaneView = !monitorOnly && (rankingOn || (desktop && gatherOpen));
  const measure: RankingMeasure = gatherOpen && desktop ? 'total' : rankBy;
  const ranked = useMemo(
    () => (biomethaneView && data ? rankMunicipalities(data.features, scope, measure, mapScenario) : NO_ROWS),
    [biomethaneView, data, scope, measure, mapScenario],
  );
  /** False where the state has no biomethane (Minas Gerais in Real and Ideal): the map stays as it was. */
  const measured = ranked.length > 0;
  const rankedAs = useMemo(() => rankContext(measure), [measure]);
  const displayMetric: DisplayMetric = measured ? 'biomethane_m3' : metricPick;
  const biomassType = measured ? rankedAs.biomassType : typePick;
  const selectedResidues = measured ? rankedAs.selectedResidues : residuesPick;
  const visualizationMode: VisualizationMode = measured ? 'choropleth' : vizPick;
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const want = { view: rankingOn && !monitorOnly ? 'municipalities' : null, by: rankingOn && !monitorOnly && rankBy !== 'total' ? rankBy : null };
    if (params.get('view') === want.view && params.get('by') === want.by) return;
    for (const [key, value] of Object.entries(want)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [rankingOn, rankBy, monitorOnly]);
  // ── The picked place ─────────────────────────────────────────────────────
  // One slot at the map's top right (a sheet on phones): a pick opens the
  // short card, and the card opens the full profile in its place. A click on
  // the map outside any municipality goes back to the card. Opening a tool
  // clears the pick, so the slot never holds two things.
  const [placeView, setPlaceView] = useState<'card' | 'profile'>('card');
  // In Brazil the pick is the Monitor's `area`; in SP and MG it is the CP2B feature (`m`).
  const pickedCode = monitorOnly
    ? bz.selectedCode
    : selectedMunicipality?.properties?.ibge_code != null ? String(selectedMunicipality.properties.ibge_code) : null;
  // The view follows the pick during render, not in an effect (React's advice for state that follows other state).
  if (pickedCode === null && placeView !== 'card') setPlaceView('card');
  const placeOpen = desktop && pickedCode !== null;
  const rightClear = placeOpen ? (placeView === 'card' ? CARD_CLEAR : SLOT_CLEAR) : 0;
  // The DOM event of the last municipality click: the map's own click on the same event is not "outside".
  const lastUnitEvent = useRef<Event | null>(null);
  // After a pick by the reader (a click, the search, a row of a tool), focus
  // moves to the card's heading, and to the profile's when it opens. Never on a load
  // from a link: the reader has not asked for anything yet.
  const revealProfile = useRef(false);
  /** How many times the reader picked a place: the phones' sheet closes for its card, the same place again too. */
  const [picks, setPicks] = useState(0);

  // Land around
  const landOn = activeTool === 'land';
  const [landPoint, setLandPoint] = useState<LandAroundPoint | null>(linkTools.land.point);
  const [landRadius, setLandRadius] = useState<LandAroundRadius>(linkTools.land.radius);
  // Compare: A and B as IBGE codes, in pick order.
  const compareOn = activeTool === 'compare';
  const [comparePair, setComparePair] = useState<string[]>(linkTools.compare.pair);
  // From Municípios the pair is a short card over the ranking's map; the full window is one link away.
  const [compareFull, setCompareFull] = useState(false);
  const compareBrief = desktop && compareOn && rankingOn && measured && !compareFull;
  const pickCompare = useCallback((code: string) => setComparePair((pair) => nextComparePair(pair, code, 'click') as string[]), []);
  // A search pick fills A or B but never takes one away (nextComparePair).
  const searchCompare = useCallback((code: string) => setComparePair((pair) => nextComparePair(pair, code, 'search') as string[]), []);
  // Gather: the plant's point and the catchment radius.
  const gatherOn = gatherOpen;
  const [gatherSources, setGatherSources] = useState<SplitSector[]>(linkTools.gather.sources);
  const [gatherTake, setGatherTake] = useState<GatherTake>(linkTools.gather.take);
  const [gatherPoint, setGatherPoint] = useState<LandAroundPoint | null>(linkTools.gather.point);
  const [gatherRadius, setGatherRadius] = useState<GatherRadius>(linkTools.gather.radius);
  // A link may name the plant by municipality (?hub=); its centre is the point
  // once the map's features are in.
  const [gatherHub, setGatherHub] = useState<string | null>(linkTools.gather.hub);
  // Find similar: the municipality picked, where to look, and the match a row
  // in the window points at.
  const similarOn = activeTool === 'similar';
  const [similarOf, setSimilarOf] = useState<string | null>(linkTools.similar.of);
  const [similarWithin, setSimilarWithin] = useState<SimilarWithin>(linkTools.similar.within);
  const [similarHovered, setSimilarHovered] = useState<string | null>(null);
  const pickSimilar = useCallback((code: string) => {
    setSimilarHovered(null);
    setSimilarOf(code);
  }, []);
  // The rows change with the scope, so the outline of one that goes would stay.
  const changeSimilarWithin = useCallback((within: SimilarWithin) => {
    setSimilarHovered(null);
    setSimilarWithin(within);
  }, []);
  // Truck reach: the picked site, the drive-time limit and the 50 km circle.
  const truckOn = activeTool === 'truck';
  const [truckSite, setTruckSite] = useState<string | null>(linkTools.truck.site);
  const [truckLimit, setTruckLimit] = useState<TruckLimit>(linkTools.truck.limit);
  const [truckCircle, setTruckCircle] = useState(false);
  // The site a row of the nearest list points at.
  const [truckHovered, setTruckHovered] = useState<string | null>(null);
  // The tool a link opened with its pick, framed on arrival (useToolFraming).
  // Once the reader leaves it, reopening the tool is not an arrival any more.
  const [arrivalTool, setArrivalTool] = useState<MapToolId | null>(openedWith.arrival);
  // A new pick leaves the link too: a link whose pick never drew must not
  // make the reader's first click move the map.
  const leftLinkPick =
    (arrivalTool === 'land' && landPoint !== linkTools.land.point) ||
    (arrivalTool === 'compare' && comparePair !== linkTools.compare.pair) ||
    (arrivalTool === 'gather' && (gatherPoint !== linkTools.gather.point || gatherHub !== linkTools.gather.hub)) ||
    (arrivalTool === 'similar' && similarOf !== linkTools.similar.of) ||
    (arrivalTool === 'truck' && truckSite !== linkTools.truck.site);
  if (arrivalTool !== null && (activeTool !== arrivalTool || leftLinkPick)) setArrivalTool(null);
  // A tool that draws its own municipality layer hides the choropleth and its legends.
  const fillHiddenByTool = landOn || (compareOn && !compareBrief) || (gatherOn && !(desktop && measured)) || similarOn;
  // Cruzar: the analysis is the map's own ?a=; the tool is how it reaches
  // approved accounts while MAP_ANALYSES_ENABLED keeps it off the public map.
  const crossOn = activeTool === 'cross';
  const activeRegistryId = activeAnalysis && isRegistryRef(activeAnalysis) ? registryId(activeAnalysis) : null;
  // Asked for only where they can show: Cruzar, the panel (flag on), or a link.
  const registryList = useRegistryAnalyses((crossOn || MAP_ANALYSES_ENABLED || activeRegistryId !== null) && !monitorOnly);
  const registryDetail = useRegistryAnalysis(activeRegistryId, activeRegistryId !== null && !monitorOnly);
  // The API's 404 (or a list without it) reads the same as a malformed link.
  const registryHidden = activeRegistryId !== null && (
    (registryDetail.isSuccess && registryDetail.data === null)
    || (registryList.isSuccess && !registryList.data?.some((meta) => meta.id === activeRegistryId))
  );
  const analysisUnavailable = registryUnavailable || registryHidden;
  // What was chosen, less a registry analysis the API will not serve.
  const analysisChosen = registryHidden ? null : activeAnalysis;
  // A registry analysis is shown whenever the API served it, flag or not.
  const analysisShown: MapAnalysisRef | null =
    analysisChosen && (isRegistryRef(analysisChosen) || MAP_ANALYSES_ENABLED || (crossOn && toolAccess === 'allowed'))
      ? analysisChosen
      : null;
  const registryAnswer = tAnalyses('registry_answer');
  const registryViews = useMemo(
    () => (registryList.data ?? []).map((meta) => registryView(meta, viewLocale, registryAnswer)),
    [registryList.data, viewLocale, registryAnswer],
  );
  const analysisView: AnalysisView | null = !analysisShown
    ? null
    : isAnalysisId(analysisShown)
      ? builtInView(analysisShown, tAnalyses)
      : (registryViews.find((v) => v.ref === analysisShown) ?? null);
  // Drop the link's ?a=, so the URL matches the plain map it opened.
  useEffect(() => {
    if (!analysisUnavailable || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('a')) return;
    params.delete('a');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, [analysisUnavailable]);
  // The municipality whose cell the Cruzar window marks (a click or a search pick).
  const [crossPick, setCrossPick] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = writeMapToolParams(window.location.search, {
      tool: activeTool,
      land: { point: landPoint, radius: landRadius },
      compare: { pair: comparePair },
      gather: { point: gatherPoint, radius: gatherRadius, hub: gatherPoint ? null : gatherHub, sources: gatherSources, take: gatherTake },
      similar: { of: similarOf, within: similarWithin },
      truck: { site: truckSite, limit: truckLimit },
    });
    const query = params.toString();
    const next = `${window.location.pathname}${query ? `?${query}` : ''}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', next);
  }, [activeTool, landPoint, landRadius, comparePair, gatherPoint, gatherRadius, gatherHub, gatherSources, gatherTake, similarOf, similarWithin, truckSite, truckLimit]);

  // Choose a bivariate analysis (or none). It paints the choropleth, so the map
  // goes back to the choropleth mode, and the theme highlight goes.
  const handleAnalysisChange = useCallback((next: MapAnalysisRef | null) => {
    setActiveAnalysis(next);
    setRegistryUnavailable(false);
    if (next) {
      setVisualizationMode('choropleth');
      setShowClusterPanel(false);
      setSelectedClusterId(null);
      // An analysis and a Biomass Monitor crop both paint the choropleth: one at a time.
      clearCrop();
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (next) {
        params.set('a', next);
        params.set('mode', 'choropleth');
      } else {
        params.delete('a');
      }
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
    }
  }, [clearCrop]);

  const closeTool = useCallback(() => {
    // Closing Cruzar ends the analysis it painted.
    if (activeTool === 'cross') handleAnalysisChange(null);
    setActiveTool(null);
    setLandPoint(null);
    setComparePair([]);
    setCrossPick(null);
    setGatherPoint(null);
    setGatherHub(null);
    // The next plant starts with everything there is, not with this one's share.
    setGatherSources(NEW_PLANT.sources);
    setGatherTake(NEW_PLANT.take);
    setSimilarOf(null);
    setSimilarHovered(null);
    setTruckSite(null);
    setTruckCircle(false);
    setTruckHovered(null);
  }, [activeTool, handleAnalysisChange]);

  // Gather places the plant where the map is clicked (the shapes are hidden
  // while it is on, so the click reaches the map).
  const handleGatherPick = useCallback((point: LandAroundPoint) => {
    if (toolAccess !== 'allowed') return;
    setGatherHub(null);
    setGatherPoint(point);
  }, [toolAccess]);

  // The window names the place from the server's nearest municipality: while
  // Land around is on, the municipality shapes are hidden and take no clicks.
  const handleLandPick = useCallback((point: LandAroundPoint) => {
    if (toolAccess !== 'allowed') return;
    setLandPoint(point);
  }, [toolAccess]);
  const [mousePosition, setMousePosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showExport, setShowExport] = useState(false);

  // Write URL whenever filter state changes
  const syncURL = useCallback((
    mode: VisualizationMode,
    type: BiomassType,
    residues: ResidueType[],
    metric: DisplayMetric,
  ) => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    params.set('mode', mode);
    if (type !== 'total') params.set('type', type); else params.delete('type');
    if (residues.length > 0) params.set('r', residues.join(',')); else params.delete('r');
    params.delete('q');
    if (metric !== 'biomass_tons') params.set('metric', metric); else params.delete('metric');
    // Every caller is a map choice that ends the analysis.
    params.delete('a');
    setActiveAnalysis(null);
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, []);

  // One way to select a municipality, whether by a click, the search or the URL:
  // the profile opens, the outline follows, and the URL keeps it (?m=<ibge>).
  const selectMunicipality = useCallback((feature: MunicipalityFeature | null, frame = false) => {
    setSelectedMunicipality(feature);
    if (feature && frame) setFitKey((k) => k + 1);
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const code = feature?.properties?.ibge_code;
    if (code != null && code !== '') params.set('m', String(code)); else params.delete('m');
    params.delete('q');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, []);

  // Phones: opening the ranking ends the analysis and the colour mode on the map; leaving it brings them back.
  const beforeRanking = useRef<{ analysis: MapAnalysisRef | null; colorMode: ColorMode } | null>(null);

  // The tab before a place with the Monitor only: the way back returns to it.
  const tabBeforeMonitor = useRef<MapPanelTab | null>(null);
  const { update: updateBrazil, selectedArea: brazilPicked } = bz;
  /** Another place, or the same one asked for whole. `pick`: a municipality to open there; without it, the one picked now goes along. */
  const handleScopeChange = useCallback((next: MapScope, pick?: string) => {
    if (next === scope && !pick) {
      // "Estado inteiro", or a place chosen again: the place itself, with no municipality picked in it.
      if (monitorOnly) updateBrazil({ area: null });
      else if (activeTool === 'cross') setCrossPick(null);
      else selectMunicipality(null);
      return;
    }
    newHistoryEntry();
    const toMonitor = !hasBiogas(next);
    const nextResidues = sanitizeResiduesForScope(next, residuesPick);
    // The tools read the CP2B collection: the open one closes where there is none, and a searched municipality takes its place.
    if (activeTool && (toMonitor || pick)) closeTool();
    let tab = panelTab;
    if (toMonitor) {
      if (!monitorOnly) tabBeforeMonitor.current = !desktop && tab === 'municipalities' ? 'potential' : tab;
      // Brasil has no potential of its own: the Monitor is what it paints. A state or region without
      // a calculation opens on what it has.
      if (next === SCOPE_BRAZIL ? tab === 'potential' : tab !== 'layers' && tab !== 'sources') tab = 'monitor';
      // No ranking there, and none waiting under another tab on the way back.
      setRankingOn(false);
    } else if (monitorOnly) {
      // Back where the potential is: the Monitor only while it has something on this map, else the tab from before.
      if (tab === 'monitor' && cropPick.crop === null && !feedChosen) {
        const before = tabBeforeMonitor.current;
        tab = before === null || before === 'monitor' || (before === 'project' && pick) ? 'potential' : before;
      }
      if (desktop && tab === 'municipalities') setRankingOn(true);
    }
    setPanelTab(tab);
    // The phones' ranking ends where there is none. What it had put aside is kept in memory, not in this
    // place's link: São Paulo or Minas Gerais shows it again on the way back.
    if (toMonitor && !desktop && rankingOn) {
      const before = beforeRanking.current;
      beforeRanking.current = null;
      setPanelTab('monitor');
      if (before) {
        setColorMode(before.colorMode);
        if (before.analysis && !activeAnalysis) setActiveAnalysis(before.analysis);
      }
    }
    // The co-digestion cluster panel is SP data: it does not stay over the Monitor's map.
    if (toMonitor) { setShowClusterPanel(false); setSelectedClusterId(null); }
    // The picked municipality goes along when the next place holds it (Brasil switches to
    // municipalities to show it). SP and MG hold none of each other's, so between them the pick ends.
    const now = monitorOnly
      ? brazilPicked?.level === 'municipality' ? brazilPicked.code : null
      : selectedMunicipality?.properties?.ibge_code != null ? String(selectedMunicipality.properties.ibge_code) : null;
    const carried = pick ?? (now !== null && inScope(next, now) ? now : null);
    pendingPick.current = toMonitor ? null : carried;
    if (toMonitor) {
      // The crop on the map goes along too; the place shows its largest one if it has none of it.
      const { crop, qty, year, source } = cropPick;
      const painted = !monitorOnly && cropOn && crop
        ? { crop, qty, source, ...(year === null ? {} : { year }) }
        : {};
      updateBrazil({ ...painted, area: carried, ...(next === SCOPE_BRAZIL && carried ? { level: 'municipality' as const } : {}) });
    }
    // Projeto stays open into São Paulo or Minas Gerais, so its tool opens with it.
    if (!toMonitor && !pick && desktop && tab === 'project') setActiveTool('gather');
    setScope(next);
    setSelectedMunicipality(null);
    setHoveredMunicipality(null);
    setSelectedResidues(nextResidues);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      // With Brazil on offer, a link without a scope opens Brazil, so SP is named too.
      if (MONITOR_ENABLED) params.set('scope', scopeParamValue(next));
      else if (next === SAO_PAULO_UF) params.delete('scope');
      else params.set('scope', next);
      // Each view stays in memory for a way back, but only the shown one's
      // parameters stay in the link: a Monitor link carries no CP2B view (mode, r, type,
      // metric, a, tool, q), and an SP or MG link no Monitor view, so the two never mix.
      params.delete('m');
      if (toMonitor) {
        CP2B_LINK_PARAMS.forEach((key) => params.delete(key));
        // The rest of the view follows when the place has loaded; a reload before that keeps the city.
        if (carried) params.set('area', carried); else params.delete('area');
      } else {
        MONITOR_PARAMS.forEach((key) => params.delete(key));
        params.delete('q');
        // Back from the Monitor's map, the link lost the CP2B view on the way in: it is written again
        // from memory. Between SP and MG the link still has it and keeps it.
        if (monitorOnly) {
          params.set('mode', vizPick);
          if (typePick !== 'total') params.set('type', typePick);
          if (metricPick !== 'biomass_tons') params.set('metric', metricPick);
          // The analysis still paints the SP map, so its link comes back with it.
          if (activeAnalysis) params.set('a', activeAnalysis);
        }
        if (nextResidues.length > 0) params.set('r', nextResidues.join(','));
        else params.delete('r');
      }
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
    }
  }, [residuesPick, activeTool, closeTool, setScope, scope, monitorOnly, vizPick, typePick, metricPick, activeAnalysis, updateBrazil, brazilPicked, cropPick, cropOn, selectedMunicipality, selectMunicipality, desktop, panelTab, rankingOn, feedChosen]);

  const handleVisualizationModeChange = (mode: VisualizationMode) => {
    setVisualizationMode(mode);
    clearCrop(); // Touching "O mapa mostra" goes back to the biogas view.
    if (mode !== 'clusters') { setShowClusterPanel(false); setSelectedClusterId(null); }
    syncURL(mode, biomassType, selectedResidues, displayMetric);
  };

  const handleDisplayMetricChange = (metric: DisplayMetric) => {
    setDisplayMetric(metric);
    clearCrop(); // Touching "O mapa mostra" goes back to the biogas view.
    syncURL(visualizationMode, biomassType, selectedResidues, metric);
  };

  // A pick with no value in the metric on the map moves to one of the metrics on offer that has it here.
  const metricForPick = (type: BiomassType, residues: ResidueType[]): DisplayMetric =>
    metricWithData((data?.features ?? []).filter((f) => ufOf(f.properties?.ibge_code) === scope), displayMetric, {
      biomassType: type, selectedResidues: residues, scenario: mapScenario,
    });

  const handleBiomassTypeChange = (type: BiomassType) => {
    const sectorResidues: Record<Exclude<BiomassType, 'total'>, ResidueType[]> = {
      agricultural: ['sugarcane', 'soybean', 'corn', 'coffee', 'citrus'],
      livestock: ['cattle', 'swine', 'poultry', 'aquaculture'],
      urban: ['rsu', 'rpo', 'sewage'],
    };
    const residues = sanitizeResiduesForScope(
      scope,
      type === 'total' ? [] : sectorResidues[type],
    );
    const nextMetric = metricForPick(type, residues);
    setBiomassType(type);
    setSelectedResidues(residues);
    setDisplayMetric(nextMetric);
    clearCrop(); // Touching "O mapa mostra" goes back to the biogas view.
    onBiomassTypeChange?.(type);
    syncURL(visualizationMode, type, residues, nextMetric);
  };

  const handleResiduesChange = (residues: ResidueType[]) => {
    const scopedResidues = sanitizeResiduesForScope(scope, residues);
    const nextMetric = metricForPick(biomassType, scopedResidues);
    setSelectedResidues(scopedResidues);
    setDisplayMetric(nextMetric);
    clearCrop(); // Touching "O mapa mostra" goes back to the biogas view.
    syncURL(visualizationMode, biomassType, scopedResidues, nextMetric);
  };


  const handleOpacityChange = (val: number) => {
    setOpacity(val);
    onOpacityChange?.(val);
  };

  // ── Municipality interaction callbacks (Phase 2) ──────────────────────────
  // A pick the reader made: the card opens and its heading takes focus once it
  // is drawn (the effect below). A pick from a list inside the profile stays there.
  const pickByReader = useCallback((feature: MunicipalityFeature, frame = false, view: 'card' | 'profile' = 'card') => {
    revealProfile.current = true;
    setPicks((n) => n + 1);
    setPlaceView(view);
    selectMunicipality(feature, frame);
  }, [selectMunicipality]);
  const showPlaceView = useCallback((view: 'card' | 'profile') => {
    revealProfile.current = true;
    setPlaceView(view);
  }, []);
  useEffect(() => {
    if (!revealProfile.current || !pickedCode) return;
    revealProfile.current = false;
    // The profile is loaded on demand, so its heading may take a few frames to appear.
    let tries = 0;
    let frame = 0;
    const focusHeading = () => {
      // On phones the card and the profile share the id, and the one closing stays for its exit (MapPresence).
      const heading = [...document.querySelectorAll<HTMLElement>(`[id="${PROFILE_TITLE_ID}"]`)].find((el) => !el.closest('[data-leaving]'));
      if (heading) heading.focus({ preventScroll: true });
      else if (tries++ < 30) frame = requestAnimationFrame(focusHeading);
    };
    frame = requestAnimationFrame(focusHeading);
    return () => cancelAnimationFrame(frame);
  }, [selectedMunicipality, pickedCode, placeView]);

  // Brazil: a pick by the reader (a click on a unit, the search, a row of the
  // full panel), with the same rules as SP's: the card opens, focus
  // goes to its heading, and the map's own click on the same DOM event is not
  // "outside".
  const pickBrazil = useCallback((code: string, domEvent?: Event, patch?: { level: 'municipality' }, view: 'card' | 'profile' = 'card') => {
    lastUnitEvent.current = domEvent ?? null;
    revealProfile.current = true;
    setPicks((n) => n + 1);
    setPlaceView(view);
    updateBrazil({ ...patch, area: code });
  }, [updateBrazil]);

  // Closing the place gives the focus back to the map, not to the page's top.
  const closePlace = useCallback(() => {
    if (monitorOnly) updateBrazil({ area: null });
    else selectMunicipality(null);
    document.querySelector<HTMLElement>('.pilar-primary-map .leaflet-container')?.focus({ preventScroll: true });
  }, [monitorOnly, updateBrazil, selectMunicipality]);

  // With a tool open, a click on a municipality goes to the tool, never to the
  // profile.
  const handleMunicipalityClick = useCallback((feature: MunicipalityFeature, domEvent?: Event) => {
    // The map gets the same DOM event next (BackgroundClick); this marks it as a shape click.
    lastUnitEvent.current = domEvent ?? null;
    switch (activeTool) {
      case 'land':
        // The click places the circle (LandAroundLayer).
        return;
      case 'compare':
        // CompareLayer picks on its own outlines; this covers any other path.
        if (toolAccess === 'allowed' && feature.properties?.ibge_code != null) pickCompare(String(feature.properties.ibge_code));
        return;
      case 'similar':
        // SimilarLayer picks on its own outlines; this covers any other path.
        if (toolAccess === 'allowed' && feature.properties?.ibge_code != null) pickSimilar(String(feature.properties.ibge_code));
        return;
      case 'truck':
        // Truck reach picks its sites, not municipalities.
        return;
      case 'cross':
        // The window marks the municipality's cell; the profile stays shut.
        if (feature.properties?.ibge_code != null) setCrossPick(String(feature.properties.ibge_code));
        return;
      case null:
        pickByReader(feature);
        return;
      default:
        // A tool on offer that takes municipalities handles them here.
        return;
    }
  }, [pickByReader, activeTool, toolAccess, pickCompare, pickSimilar]);

  // Opening a tool closes the profile; picking the open tool, or none, closes it.
  const selectTool = useCallback((tool: MapToolId | null) => {
    if (tool === null || tool === activeTool) { closeTool(); return; }
    closeTool();
    selectMunicipality(null);
    setActiveTool(tool);
    setCompareFull(true);
  }, [activeTool, closeTool, selectMunicipality]);

  // The panel's tabs. Three of them say what the map paints (Potencial, Monitor, Municípios) and
  // Projeto opens its tool; the others are looked at over whatever is painted.
  const openTab = (tab: MapPanelTab) => {
    setPanelTab(tab);
    // A plant that was never placed leaves with its tab.
    const leaveProject = () => {
      if (gatherOn && (!gatherAt || tab === 'potential' || tab === 'monitor' || tab === 'municipalities')) closeTool();
    };
    if (tab === 'project') {
      if (!monitorOnly && !gatherOn) selectTool('gather');
    } else if (tab === 'municipalities') {
      if (activeTool && !compareBrief) closeTool();
      // Where there is no ranking the tab says so; it is painted on the way back to a state that has one.
      if (!monitorOnly) setRankingOn(true);
    } else {
      leaveProject();
      if (tab === 'potential' || tab === 'monitor') {
        if (compareBrief) closeTool();
        setRankingOn(false);
      }
    }
    if (tab === 'project' || tab === 'municipalities') {
      if (activeAnalysis) handleAnalysisChange(null);
      setColorMode('biogas');
      setShowClusterPanel(false);
      setSelectedClusterId(null);
    }
  };

  const openPhoneRanking = () => {
    beforeRanking.current = { analysis: activeAnalysis, colorMode };
    openTab('municipalities');
  };
  const leavePhoneRanking = () => {
    const before = beforeRanking.current;
    beforeRanking.current = null;
    // Something else already took the map (the Biomass Monitor bar): it stays.
    if (!rankingOn) return;
    setRankingOn(false);
    if (!before) return;
    setColorMode(before.colorMode);
    if (before.analysis && !activeAnalysis) handleAnalysisChange(before.analysis);
  };

  // The municipality the URL (or the caller) names, selected and framed once the
  // data is in. Matched as the search matches, among the municipalities of the
  // current scope; an unknown one is dropped quietly, leaving the map as it is.
  useEffect(() => {
    const wanted = pendingPick.current;
    if (!wanted || !data) return;
    const inScope = data.features.filter(
      (f) => isPublicMapMunicipality(f.properties?.ibge_code) && ufOf(f.properties?.ibge_code) === scope,
    );
    const [match] = searchMunicipalities(
      inScope,
      wanted,
      (f) => ({ name: f.properties?.name ?? '', code: f.properties?.ibge_code ?? '' }),
      1,
    );
    pendingPick.current = null;
    if (match) selectMunicipality(match, true);
  }, [data, scope, selectMunicipality, trips]);

  // ── Back and Forward ───────────────────────────────────────────────────────
  // Everything an entry's link describes, in one render: the effects that mirror the view in the
  // address then find it there already. What a link does not carry (scenario, layers, basemap, the other
  // kind of place's own view) stays as it is.
  const restoreView = (search: string) => {
    const link = readMapLink(search);
    const samePlace = link.scope === scope;
    setPlaying(false);
    setScope(link.scope);
    setChangeOn(link.change);
    setRankingOn(link.ranking);
    feed.restore(search);
    setLinkTools(link.tools);
    setActiveTool(link.tool);
    setArrivalTool(link.arrival);
    setLandPoint(link.tools.land.point);
    setLandRadius(link.tools.land.radius);
    setComparePair(link.tools.compare.pair);
    setCompareFull(false);
    setGatherPoint(link.tools.gather.point);
    setGatherHub(link.tools.gather.hub);
    setGatherRadius(link.tools.gather.radius);
    setGatherSources(link.tools.gather.sources);
    setGatherTake(link.tools.gather.take);
    setSimilarOf(link.tools.similar.of);
    setSimilarWithin(link.tools.similar.within);
    setSimilarHovered(null);
    setTruckSite(link.tools.truck.site);
    setTruckLimit(link.tools.truck.limit);
    setTruckCircle(false);
    setTruckHovered(null);
    setCrossPick(null);
    setHoveredMunicipality(null);
    setShowClusterPanel(false);
    setSelectedClusterId(null);
    // The same municipality stays as it is; another one is selected and framed by the effect above.
    const samePick = !link.onMonitor && samePlace && link.pick !== null && link.pick === pickedCode;
    pendingPick.current = link.onMonitor || samePick ? null : link.pick;
    if (!samePick) {
      setSelectedMunicipality(null);
      setPlaceView('card');
    }
    if (link.onMonitor) {
      bz.restore(search, link.scope);
      // Its tool closed, so the analysis it painted ended with it.
      if (activeTool === 'cross') setActiveAnalysis(null);
    } else {
      cropMap.restore(search);
      setVisualizationMode(link.mode);
      setBiomassType(link.type);
      setSelectedResidues(link.residues);
      setDisplayMetric(link.metric);
      setRankBy(link.rankBy);
      // The phones' ranking gives back what it had put aside when it closes.
      beforeRanking.current = link.ranking && !desktop ? { analysis: activeAnalysis, colorMode } : null;
      setActiveAnalysis(link.analysis);
      setRegistryUnavailable(link.registry && link.analysis === null);
      if (link.ranking || link.tool === 'gather') setColorMode('biogas');
    }
    // A tab the link does not contradict stays; an empty Monitor is not one to come back to.
    const looksOver = panelTab === 'layers' || panelTab === 'sources';
    const before = tabBeforeMonitor.current;
    if (monitorOnly && !link.onMonitor && !looksOver) setPanelTab(link.tab === 'potential' && (before === 'analyses' || before === 'layers' || before === 'sources') ? before : link.tab);
    else if (!looksOver && !(link.tab === 'potential' && (panelTab === 'analyses' || panelTab === 'monitor'))) setPanelTab(link.tab);
    if (!monitorOnly && link.onMonitor) tabBeforeMonitor.current = panelTab;
    // From one of its municipalities back to the whole place.
    if (samePlace && pickedCode !== null && link.arrival === null && !(link.onMonitor ? new URLSearchParams(search).has('area') : link.pick !== null)) setWholePlaceTrips((n) => n + 1);
    setTrips((n) => n + 1);
  };
  const latestRestore = useRef(restoreView);
  useEffect(() => {
    latestRestore.current = restoreView;
  });
  useEffect(() => {
    const map = window.location.pathname;
    const onPopState = () => {
      // To another page the router takes it from here. It listens too, and has drawn this page with the new
      // address by now, so the address cannot tell whether the view changed: the same one is put back as it is.
      if (window.location.pathname === map) latestRestore.current(window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleMunicipalityHover = useCallback((feature: MunicipalityFeature | null, e?: MouseEvent) => {
    setHoveredMunicipality(feature);
    if (e) setMousePosition({ x: e.clientX, y: e.clientY });
  }, []);

  // ── Keyboard shortcuts ─────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // A menu that closed on this Escape (Temas, state) marks it handled;
      // closing a menu must not also drop the selected municipality.
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (activeTool) closeTool();
        else if (pickedCode !== null) closePlace();
        return;
      }
      // "/" goes to the map's own search, the only one on this page.
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const search = document.querySelector<HTMLInputElement>('[data-tour="map-search"] input');
        // On phones the search is inside the place sheet, behind its button.
        const sheet = search ? null : document.querySelector<HTMLButtonElement>('[data-tour="map-search"] button');
        if (!search && !sheet) return;
        e.preventDefault();
        search?.focus();
        sheet?.click();
        return;
      }
      if (e.key === 'e' || e.key === 'E') {
        if (DATA_EXPORT_ENABLED) setShowExport(true);
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, closeTool, pickedCode, closePlace]);

  // ── Layer state ─────────────────────────────────────────────────────────────
  // Names are copy (Map.layerNames.<id>) and are attached at render time, so
  // they always follow the page locale; state holds only id, visibility, icon.
  const [layers, setLayers] = useState<MapLayerState[]>(INITIAL_LAYERS);
  const tLayerNames = useTranslations('Map.layerNames');
  const namedLayers = useMemo(
    () => layers.map((layer) => ({ ...layer, name: tLayerNames(layer.id) })),
    [layers, tLayerNames]
  );
  // Brasil's Camadas: the national layers as they are; SP's base map and the layers loaded for
  // São Paulo shown off and locked, so a switch never promises the whole country and draws one state.
  const tBrazil = useTranslations('Map.brazil');
  const brazilLayers = useMemo(
    () =>
      namedLayers.map((layer) =>
        BRAZIL_LAYER_IDS.has(layer.id)
          ? layer
          : {
              ...layer,
              visible: false,
              disabledReason: CP2B_BASE_LAYER_IDS.has(layer.id) ? tBrazil('layer_cp2b') : tBrazil('layer_sp_only'),
            },
      ),
    [namedLayers, tBrazil],
  );
  const [infrastructureStatuses, setInfrastructureStatuses] = useState<Record<string, InfrastructureLayerStatus>>({});

  const [showMapBiomasLegend, setShowMapBiomasLegend] = useState(false);
  // Mobile: the choropleth legend is collapsed to a chip by default and
  // expands on tap, so it doesn't crowd the small screen.
  const [legendOpenMobile, setLegendOpenMobile] = useState(false);

  const handleLayerToggle = (layerId: string, visible: boolean) => {
    setLayers(prev => prev.map(l => l.id === layerId ? { ...l, visible } : l));
    if (!visible) {
      setInfrastructureStatuses(prev => {
        const next = { ...prev };
        delete next[layerId];
        return next;
      });
    }
    if (layerId === 'mapbiomas') setShowMapBiomasLegend(visible);
    if (layerId === 'intermediate-regions') {
      setIntermediateRegionsEnabled(visible);
    }
  };


  // An analysis brings its infrastructure as context (plants for the gap,
  // pipelines for siting) and takes it away when it ends. Only the layers the
  // analysis itself switched on are taken away: one the reader already had on
  // stays on. Truck reach brings the gas pipelines the same way.
  // The tool windows sit under the control row, however many lines it wraps to.
  const topRowRef = useTopRowClearance();

  const analysisOwnedLayersRef = useRef<readonly string[]>([]);
  // As a string, so a registry view rebuilt on each render does not re-run it.
  const analysisLayersKey = (analysisView?.layers ?? []).join(',');
  useEffect(() => {
    const next: readonly string[] = [
      ...(analysisLayersKey ? analysisLayersKey.split(',') : []),
      ...(truckOn ? TRUCK_CONTEXT_LAYERS : []),
    ];
    if (analysisOwnedLayersRef.current.length === 0 && next.length === 0) return;
    setLayers(prev => {
      const owned = analysisOwnedLayersRef.current;
      const nowOwned: string[] = [];
      const updated = prev.map(l => {
        if (next.includes(l.id)) {
          if (owned.includes(l.id)) nowOwned.push(l.id);
          if (l.visible) return l;
          nowOwned.push(l.id);
          return { ...l, visible: true };
        }
        if (owned.includes(l.id) && l.visible) return { ...l, visible: false };
        return l;
      });
      analysisOwnedLayersRef.current = nowOwned;
      return updated;
    });
  }, [analysisLayersKey, truckOn]);

  const visibleLayerIds = useMemo(
    () => layers.filter(l => l.visible).map((l): string => l.id),
    [layers]
  );
  // Land around takes every click on the map, and the municipality shapes
  // would catch it first; while the tool is on they step aside (fill, its
  // beta overlays and legends), and come back as they were when it closes.
  // The residue-mix colours lie over the municipalities: the fill under them is left clear, or the two
  // would blend into colours the legend does not have. The shapes stay, for the click and the hover.
  const mixPainted = !fillHiddenByTool && !typologyLoading &&
    ((isCnMode && Object.keys(cnByIbge).length > 0) || (isTypologyMode && Object.keys(typologyMap).length > 0));
  const showMunicipalityFill = visibleLayerIds.includes('municipalities') && !fillHiddenByTool;
  // Declared here, above the filtering memo, because the scope filter has to
  // know about it: the beta layer is the one thing allowed to survive a scope
  // that is not its own.
  const showNationalBeta = visibleLayerIds.includes(MG_BETA_LAYER_ID);
  const infrastructureAlerts = useMemo(
    () => Object.values(infrastructureStatuses).filter(status =>
      visibleLayerIds.includes(status.layerType) &&
      (status.state === 'empty' || status.state === 'error')
    ),
    [infrastructureStatuses, visibleLayerIds]
  );
  const handleInfrastructureStatus = useCallback((status: InfrastructureLayerStatus) => {
    setInfrastructureStatuses(prev => ({ ...prev, [status.layerType]: status }));
  }, []);
  const getLayerLabel = useCallback((layerId: string) => {
    return namedLayers.find(layer => layer.id === layerId)?.name || layerId;
  }, [namedLayers]);

  // ── Scenario scaling (per-residue, per-municipality) ────────────────────────
  // Baseline = "Médio Prazo". Other scenarios scale each *_biogas_m3_year field by
  // its residue's canonical factor, so each municipality responds to its own mix.
  const scaledData = useMemo(() => {
    if (!data || mapScenario === 'baseline') return data;
    return {
      ...data,
      features: data.features.map((f) => ({
        ...f,
        properties: applyScenarioToProps(
          f.properties as unknown as Record<string, unknown>,
          mapScenario
        ) as unknown as MunicipalityFeature['properties'],
      })),
    } as MunicipalityCollection;
  }, [data, mapScenario]);

  // ── Data filtering ──────────────────────────────────────────────────────────
  const filteredData = useMemo(() => {
    if (!scaledData) return scaledData;

    const filtered: MunicipalityFeature[] = scaledData.features.filter((feature) => {
      const props = feature.properties;

      // Scope filter: keep only the selected state (SP by default), or all of
      // Brazil. The UF is the first two digits of the IBGE code. This also
      // trims the rendered polygon count without any backend change.
      //
      // The national beta layer is the one exception, and without it the toggle
      // did nothing at all in the default (SP) scope: it promised "demais
      // municípios do Brasil" while this line had already dropped every one of
      // them, so MunicipalityLayer and BETA_STYLE — both correct — never
      // received a single feature to draw.
      if (!isPublicMapMunicipality(props.ibge_code)) return false;
      const isBeta = isMinasGerais(props.ibge_code);
      const inScope = scope === SCOPE_BRAZIL || ufOf(props.ibge_code) === scope;
      if (!inScope && !(showNationalBeta && isBeta)) return false;

      // Search query filter
      // Only a caller's filter narrows by name: the map's own search selects instead.
      const query = activeFilters?.searchQuery;
      // By name or IBGE code, as everywhere (lib/municipalitySearch).
      if (query && !matchesMunicipality(query, props.name, props.ibge_code)) return false;

      // Every filter below this line reads a number that only São Paulo has. A
      // beta polygon carries none of them and is not painted by the ramp
      // anyway — it is flat context — so it passes them rather than vanishing
      // the moment any filter is touched.
      if (isBeta && scope !== '31') return true;

      // Biogas range filter
      if (activeFilters?.minBiogas && props.total_biogas_m3_year < activeFilters.minBiogas) return false;
      if (activeFilters?.maxBiogas && props.total_biogas_m3_year > activeFilters.maxBiogas) return false;

      // Residue type filter
      if (activeFilters?.residueTypes && activeFilters.residueTypes.length > 0) {
        const ok = activeFilters.residueTypes.some(type => {
          if (type === 'agricultural') return props.agricultural_biogas_m3_year > 0;
          if (type === 'livestock') return props.livestock_biogas_m3_year > 0;
          if (type === 'urban') return props.urban_biogas_m3_year > 0;
          return false;
        });
        if (!ok) return false;
      }

      // Specific residue filter — only meaningful where the per-residue
      // breakdown exists (SP today). Elsewhere the fields are zero, so applying
      // it would blank the map; skip it and let the aggregate bands show.
      //
      // This read the legacy `{residue}_biogas_m3_year` columns until the
      // payload stopped carrying them (fields=map trims them as detail-only), at
      // which point every municipality failed the test and picking a residue
      // emptied the map instead of filtering it. hasAnySelectedResidue reads the
      // served scenario shares, which is what the choropleth paints too, so the
      // polygons kept and the values shown can no longer disagree.
      // The ranking lists a place with none of its origin, so the map keeps it too.
      if (!measured && residueBreakdownAvailable && !hasAnySelectedResidue(props, selectedResidues, mapScenario)) {
        return false;
      }

      // Region filter
      if (activeFilters?.regions && activeFilters.regions.length > 0) {
        if (!activeFilters.regions.includes(props.intermediate_region)) return false;
      }

      return true;
    });

    return { ...scaledData, features: filtered } as MunicipalityCollection;
  }, [scaledData, activeFilters, selectedResidues, scope, residueBreakdownAvailable, mapScenario, showNationalBeta, measured]);

  // ── Adaptive colour scale ───────────────────────────────────────────────────
  // Classified over the selected state's municipalities CURRENTLY VISIBLE, in the
  // active metric's display unit — the same values the choropleth paints and the
  // legend prints. Beta rows are excluded because the ramp never applies to
  // them; including them would let unvalidated numbers set the class limits.
  //
  // This is what makes the residue filter legible: a single-residue slice is one
  // to two orders of magnitude below the state total, and against the fixed
  // ladder it was one flat colour.
  const scaleBreaks = useMemo(() => {
    const spec = getMetricSpec(displayMetric);
    const ctx = { biomassType, selectedResidues, scenario: mapScenario };
    const values: number[] = [];
    for (const f of filteredData?.features ?? []) {
      if (ufOf(f.properties?.ibge_code) !== scope) continue;
      const { value } = spec.rawValue(f.properties, ctx);
      if (value !== null && value > 0) values.push(spec.toDisplay(value));
    }
    return computeAdaptiveBreaks(values);
  }, [filteredData, displayMetric, biomassType, selectedResidues, mapScenario, scope]);

  // The Potencial tab's total: the same polygons, accessor and choices as the colours above. It keeps
  // the reader's own metric while Municípios or Projeto paints biomethane.
  const scopeFeatures = useMemo(
    () => (filteredData?.features ?? []).filter((f) => ufOf(f.properties?.ibge_code) === scope),
    [filteredData, scope],
  );
  const panelTotal = useMemo(
    () => paintedTotal(scopeFeatures, displayMetric, { biomassType, selectedResidues, scenario: mapScenario }),
    [scopeFeatures, displayMetric, biomassType, selectedResidues, mapScenario],
  );
  const residuesWithoutMetric = useMemo(
    () => residuesWithoutData((scaledData?.features ?? []).filter((f) => ufOf(f.properties?.ibge_code) === scope), displayMetric, mapScenario),
    [scaledData, displayMetric, mapScenario, scope],
  );

  // ── Bivariate analysis ──────────────────────────────────────────────────────
  const analysisDef = analysisShown && isAnalysisId(analysisShown) ? ANALYSES[analysisShown] : null;
  const registryShown = analysisShown !== null && isRegistryRef(analysisShown);
  const compareAllowed = compareOn && toolAccess === 'allowed';
  // Compare reads the pipelines and plants too (a public endpoint) and the land
  // cover (signed-in only).
  const siting = useSitingIndicators((Boolean(analysisDef?.needsSiting) || compareAllowed || biomethaneView) && !monitorOnly);
  const compareLandCover = useMunicipalityLandCover(LATEST_LAND_COVER_YEAR, compareAllowed && !compareBrief);
  const compareDistanceKm = useMemo(() => {
    if (comparePair.length < 2 || !data) return null;
    const [a, b] = comparePair.map((code) => centroidOf(data.features.find((f) => String(f.properties?.ibge_code) === code)));
    return a && b ? haversineKm(a, b) : null;
  }, [comparePair, data]);
  const formatNumber = useFormat().number;
  const compareDistanceLabel = useCallback(
    (km: number) => tCompare('distance', { km: formatNumber(km, { decimals: kmDecimals(km) }) }),
    [tCompare, formatNumber],
  );
  const sitingIndicators = siting.data?.available ? siting.data.indicators : null;
  const analysisWaiting = registryShown
    ? !registryDetail.data || !analysisView
    : Boolean(analysisDef?.needsSiting) && !sitingIndicators;
  const analysisFailed = registryShown
    ? registryDetail.isError || registryList.isError
    : Boolean(analysisDef?.needsSiting) && (siting.isError || siting.data?.available === false);
  const analysisUf = scope === '31' ? '31' : SAO_PAULO_UF;
  const registryDetailData = registryShown ? registryDetail.data ?? null : null;
  const analysisResult = useMemo(() => {
    // Served already classified: the server cut the classes per state.
    if (registryDetailData) return registryResult(registryDetailData, analysisUf);
    if (!analysisDef || analysisWaiting) return null;
    // Methane follows the scenario the map is on (N4 Real, N3 Ideal).
    const tier = SERVED_SOURCE_TIER[isServedScenario(mapScenario) ? mapScenario : 'real'];
    return classifyAnalysis(analysisDef, data?.features ?? [], analysisUf, sitingIndicators, `ch4_${tier}_m3_year`);
  }, [registryDetailData, analysisDef, analysisWaiting, data, analysisUf, sitingIndicators, mapScenario]);
  const analysisFillFor = useMemo(() => {
    if (!analysisResult) return null;
    const palette = daltonic ? 'cvd' : 'default';
    return (code: string) => {
      const row = analysisResult.byCode.get(code);
      return row ? analysisFill(row.cell, palette) : undefined;
    };
  }, [analysisResult, daltonic]);
  // ── Biomass Monitor: SP's colours in every scope ─────────────────────────────
  // The classes are the Monitor's national breaks as served (lib/cropClasses); the colours the
  // reader's palette ("Escala de cores"), or the colour-vision-safe one when daltonic is on.
  const [mapPaletteId] = useMapPalette();
  const [cvdPaletteId] = useCvdPalette();
  const cropColors = useMemo(
    () => cropClassColors({ daltonic, mapPalette: mapPaletteId, cvdPalette: cvdPaletteId }),
    [daltonic, mapPaletteId, cvdPaletteId],
  );
  // SP and MG: a picked crop or feedstock paints the scope's municipalities, over the biogas view.
  const changed = monitorYears.changed;
  const spPaint = measured ? undefined : paintedMap;
  const cropFill = useMemo(() => {
    if (monitorOnly || !spPaint) return null;
    const fill = changed ? changeFillFor(changed) : cropFillFor(spPaint, cropColors);
    if (!fill) return null;
    const prefix = scope === '31' ? '31' : '35';
    return (code: string) => (code.startsWith(prefix) ? fill(code) : undefined);
  }, [monitorOnly, spPaint, cropColors, scope, changed]);
  // Brasil: the bbp layer painted with the same colours, by the feedstock when one is picked.
  const brazilFill = useMemo(
    () => (!monitorOnly ? undefined : changed ? changeFillFor(changed) : cropFillFor(paintedMap, cropColors) ?? undefined),
    [monitorOnly, paintedMap, cropColors, changed],
  );
  // The feedstock is served per municipality: Brasil shows it at that level.
  const updateBrazilView = bz.update;
  const brazilLevel = bz.state.level;
  useEffect(() => {
    if (country && feed.active && brazilLevel !== 'municipality') updateBrazilView({ level: 'municipality' });
  }, [country, feed.active, brazilLevel, updateBrazilView]);
  // A state's or region's outline, for the layers whose features do not say which state they are in.
  const outlines = bz.states.data;
  const within = useMemo(
    () => (country || !monitorOnly || !outlines ? undefined : { ufs: statesOf(scope).map((s) => s.sigla), outlines: outlines.features.map((f) => f.geometry as Geometry) }),
    [country, monitorOnly, outlines, scope],
  );
  // The municipalities the map already has, for the search when the national list is not to be had.
  const brazilUnits = bz.unitsByCode;
  const knownMunicipalities = useMemo(
    () =>
      data
        ? data.features
            .filter((f) => isPublicMapMunicipality(f.properties?.ibge_code))
            .map((f) => ({ code: String(f.properties.ibge_code), name: f.properties.name }))
        : [...brazilUnits.values()].flatMap((unit) => (unit.level === 'municipality' && unit.name ? [{ code: unit.code, name: unit.name }] : [])),
    [data, brazilUnits],
  );
  const tMonitor = useTranslations('monitor');
  const cropTitle = (pick: CropPick) =>
    pick.crop
      ? [
          tMonitor.has(`crops.${cropKey(pick.crop)}`) ? tMonitor(`crops.${cropKey(pick.crop)}`) : pick.crop,
          pick.source === 'ratio' ? tBar('ratio_name') : tMonitor(`metrics.${pick.qty}`),
          pick.year ?? '',
        ].filter(Boolean).join(' · ')
      : '';
  const tBar = useTranslations('Map.monitor_bar');
  const tYears = useTranslations('Map.years');
  const yearAmount = useAmount(monitorYears.unit);
  const feedTitle = (pick: FeedstockPick) =>
    pick.variable
      ? [tBar(`feedstock.${pick.variable}`), tBar(`quantity_short.${feedstockUnit(pick.variable)}`), pick.year ?? ''].filter(Boolean).join(' · ')
      : '';
  // A crop, a feedstock and an analysis all paint the choropleth: one at a time. Painting
  // one switches to the choropleth, in the URL too, so a reload or a shared link reopens it
  // over the choropleth and not under the dots or symbols.
  const toChoropleth = () => {
    if (vizPick === 'choropleth') return;
    setVisualizationMode('choropleth');
    setShowClusterPanel(false);
    setSelectedClusterId(null);
    syncURL('choropleth', typePick, residuesPick, metricPick);
  };
  const pickCrop = (patch: Partial<CropPick>) => {
    setPlaying(false);
    if (activeAnalysis) handleAnalysisChange(null);
    toChoropleth();
    clearFeed();
    cropMap.update(patch);
  };
  const pickFeed = (patch: Partial<FeedstockPick>) => {
    setPlaying(false);
    if (activeAnalysis) handleAnalysisChange(null);
    if (!monitorOnly) toChoropleth();
    if (patch.variable) clearCropOnly();
    feed.set(patch);
  };

  // The municipality Cruzar marks, outlined on the map in place of the profile's.
  const crossPickFeature = useMemo(
    () => (crossOn && crossPick && data
      ? data.features.find((f) => String(f.properties?.ibge_code) === crossPick) ?? null
      : null),
    [crossOn, crossPick, data],
  );
  const highlighted = crossOn ? crossPickFeature : selectedMunicipality;

  const crossPicked = useMemo((): CrossPicked | null => {
    // Nothing to say until the reading is in: a loading analysis is not "no data".
    if (!crossPick || !data || !analysisResult) return null;
    const feature = data.features.find((f) => String(f.properties?.ibge_code) === crossPick);
    if (!feature) return null;
    const name = feature.properties?.name ?? crossPick;
    if (crossPick.slice(0, 2) !== analysisUf) return { name, status: 'outside', cell: null };
    const cell = analysisResult?.byCode.get(crossPick)?.cell ?? null;
    return { name, status: cell === null ? 'no_data' : 'cell', cell };
  }, [crossPick, data, analysisUf, analysisResult]);

  // ── Gather: the catchment around the plant ────────────────────────────────
  // A link by municipality (?hub=) puts the plant on its centroid until a
  // click moves it.
  const gatherAt = useMemo<LandAroundPoint | null>(() => {
    if (gatherPoint) return gatherPoint;
    if (!gatherHub || !data) return null;
    const hub = data.features.find((f) => String(f.properties?.ibge_code) === gatherHub);
    const centre = hub ? centroidOf(hub) : null;
    return centre ? { lat: centre.lat, lng: centre.lng } : null;
  }, [gatherPoint, gatherHub, data]);
  const gatherResult = useMemo(
    () => (gatherOn && toolAccess === 'allowed' && gatherAt && data
      ? gatherAround(data.features, gatherAt, gatherRadius, mapScenario)
      : null),
    [gatherOn, toolAccess, gatherAt, gatherRadius, data, mapScenario],
  );
  // What the chosen origins give, for the map's flow; and the part of it the plant receives, for the figures.
  const gatherUsed = useMemo(() => gatherResult && narrowGather(gatherResult, gatherSources, 1), [gatherResult, gatherSources]);
  const gatherPlan = useMemo(() => gatherUsed && narrowGather(gatherUsed, SPLIT_SECTORS, gatherShareOf(gatherTake)), [gatherUsed, gatherTake]);
  const gatherFeature = useMemo(() => (gatherOn && gatherAt && data ? placeOf(data.features, gatherAt) : null), [gatherOn, gatherAt, data]);
  const gatherPlace = gatherFeature?.properties?.name ?? null;
  const plantChoices = {
    amounts: gatherResult?.bySource ?? null,
    sources: gatherSources,
    onSources: setGatherSources,
    take: gatherTake,
    onTake: setGatherTake,
  };

  // ── Find similar: the twelve most like the picked municipality ────────────
  // The land cover query is Compare's (same key), so switching between the two
  // tools does not fetch it twice.
  const similarAllowed = similarOn && toolAccess === 'allowed';
  const similarLandCover = useMunicipalityLandCover(LATEST_LAND_COVER_YEAR, similarAllowed);
  const similarProfiles = useMemo(
    () => (similarAllowed && data && similarLandCover.data?.available
      ? buildProfiles(data.features, similarLandCover.data)
      : null),
    [similarAllowed, data, similarLandCover.data],
  );
  const similarResult = useMemo(
    () => (similarProfiles && similarOf ? findSimilar(similarProfiles, similarOf, similarWithin) : null),
    [similarProfiles, similarOf, similarWithin],
  );
  const similarDataState = similarLandCover.data?.available === false ? 'unavailable' : figureState(similarLandCover);
  const featureByCode = useMemo(
    () => new Map((data?.features ?? []).map((f) => [String(f.properties?.ibge_code), f])),
    [data],
  );
  const similarOfName = similarOf ? featureByCode.get(similarOf)?.properties?.name ?? null : null;
  const similarBiomethaneOf = useCallback((code: string) => {
    const props = featureByCode.get(code)?.properties;
    return props ? getBiomethaneScenarioValue(props, mapScenario).value : null;
  }, [featureByCode, mapScenario]);
  // A row opens that municipality's profile, which takes the tool's place.
  const openSimilar = useCallback((code: string) => {
    const feature = featureByCode.get(code);
    if (!feature) return;
    closeTool();
    pickByReader(feature, true);
  }, [featureByCode, closeTool, pickByReader]);

  // ── Truck reach: where a truck gets from the picked site ──────────────────
  // The sites and the routes need an approved sign-in. The choropleth stays,
  // quieter, so the roads read over it.
  const truckAllowed = truckOn && toolAccess === 'allowed';
  const truckSites = useTruckSites(truckAllowed && !monitorOnly);
  const truckReach = useTruckReach(truckSite, truckAllowed);
  const truckSiteList = truckAllowed && truckSites.data?.available ? truckSites.data.sites : NO_TRUCK_SITES;
  const truckData = truckAllowed && isTruckReachData(truckReach.data) && truckReach.data.site.site_id === truckSite
    ? truckReach.data
    : null;
  const truckPicked = useMemo(
    () => truckData?.site ?? truckSiteList.find((s) => s.site_id === truckSite) ?? null,
    [truckData, truckSiteList, truckSite],
  );
  let truckState: TruckReachState = 'loading';
  if (truckSites.data?.available === false || (truckReach.data && !isTruckReachData(truckReach.data))) truckState = 'unavailable';
  else if (truckSites.isError) truckState = 'failed';
  else if (truckReach.isError) truckState = /HTTP 404/.test(truckReach.error?.message ?? '') ? 'not_found' : 'failed';
  else if (truckData) truckState = 'ready';
  const truckSummary = useMemo(
    () => (truckData && data ? summarizeTruckReach(truckData, truckLimit, data.features, truckSiteList) : null),
    [truckData, truckLimit, data, truckSiteList],
  );
  const describeTruckSite = useCallback(
    (site: TruckSite) => t('truck.site_tip', { name: site.name, kind: t(`truck.kinds.${site.kind}`), town: site.municipality }),
    [t],
  );
  const pickTruckSite = useCallback((siteId: string) => {
    if (toolAccess === 'allowed') setTruckSite(siteId);
  }, [toolAccess]);

  // ── Pontos and Símbolos: the amounts of the state in view, by origin ───────
  // The same features the old heat and bubble views drew: the scope's state,
  // after the filters. Built only while the view is on.
  const magnitudeFeatures = useMemo(() => {
    const source = filteredData || scaledData || data;
    if (!source) return [];
    const inState = scope === '31' ? isMinasGerais : isSaoPaulo;
    return source.features.filter((f) => inState(f.properties?.ibge_code));
  }, [filteredData, scaledData, data, scope]);
  const amountMetric = isAmountMetric(displayMetric);
  const magnitudeCtx = useMemo(
    () => ({ biomassType, selectedResidues, scenario: mapScenario }),
    [biomassType, selectedResidues, mapScenario],
  );
  const dotsView = useMemo(
    () => (visualizationMode === 'dots' && amountMetric ? buildDots(magnitudeFeatures, displayMetric, magnitudeCtx) : null),
    [visualizationMode, amountMetric, magnitudeFeatures, displayMetric, magnitudeCtx],
  );
  const symbolsView = useMemo(
    () => (visualizationMode === 'symbols' && amountMetric ? buildSymbols(magnitudeFeatures, displayMetric, magnitudeCtx) : null),
    [visualizationMode, amountMetric, magnitudeFeatures, displayMetric, magnitudeCtx],
  );
  // Under the marks the municipalities are flat context: one pale fill, their
  // outlines, and the usual hover and click. Outside the state in view they
  // keep the background style.
  const contextFill = useMemo(() => {
    const prefix = scope === '31' ? '31' : '35';
    return (code: string) => (code.startsWith(prefix) ? CONTEXT_FILL : undefined);
  }, [scope]);

  // Brazil's place window: while it slides out (MapPresence keeps it mounted),
  // it shows the place it had, not an empty frame. The last picked area stays
  // until the next pick.
  // (React's "information from previous renders" pattern: set during render, guarded.)
  const [lastBrazilArea, setLastBrazilArea] = useState(bz.selectedArea);
  if (bz.selectedArea && bz.selectedArea !== lastBrazilArea) setLastBrazilArea(bz.selectedArea);

  // ── Guard states ────────────────────────────────────────────────────────────
  if (!isMounted) return <MapLoadingSkeleton />;
  // Only the first load: React Query keeps `data` during a background
  // refetch, so the map stays mounted (view, tools and selection intact).
  // A map opened in Brazil stays mounted when SP's collection loads for the
  // first time (a status line says so instead).
  if (loading && !openedOnMonitor) return <MapLoadingSkeleton />;

  // Data problems no longer blank the whole page: the base map (OSM tiles,
  // independent of our backend) always renders, with an alert banner floating
  // over it. Graceful degradation — the user keeps a working, zoomable map,
  // sees exactly what failed, and can retry.
  const noData = !error && !loading && (!data || data.features.length === 0);

  const displayData: MunicipalityCollection =
    filteredData || scaledData || data
    || ({ type: 'FeatureCollection', features: [] } as MunicipalityCollection);

  // São Paulo only. Bubble and heatmap encode magnitude as size/intensity, and
  // there is no "muted" register in those channels the way there is for a
  // choropleth fill — a beta bubble would carry the same visual weight as a
  // canonical one. So those two modes render SP exclusively, and the national
  // beta toggle applies to the choropleth, where the layer can actually be
  // subordinated instead of merely shrunk.
  const spDisplayData: MunicipalityCollection = {
    ...displayData,
    features: displayData.features.filter((f) => isSaoPaulo(f.properties?.ibge_code)),
  };
  const spCount = spDisplayData.features.length;
  const mgDisplayData: MunicipalityCollection = {
    ...displayData,
    features: displayData.features.filter((feature) => isMinasGerais(feature.properties?.ibge_code)),
  };
  const activeStateData = scope === '31' ? mgDisplayData : spDisplayData;
  const betaCount = mgDisplayData.features.length;
  const isMgScope = scope === '31';
  const activeScopeCount = activeStateData.features.length;
  const infraAlertCards = infrastructureAlerts.map(status => (
    <div
      key={status.layerType}
      className="rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-lg"
      role="status"
    >
      <p className="font-semibold">
        {t('layerAlert.unavailable', { layer: getLayerLabel(status.layerType) })}
      </p>
      <p className="mt-1 leading-snug">
        {status.state === 'error' ? t('layerAlert.error') : t('layerAlert.empty')}
      </p>
    </div>
  ));
  const activeScopeTotal = isMgScope ? MG_MUNICIPALITY_COUNT : SP_MUNICIPALITY_COUNT;
  const placeName = country ? t('place.country') : isRegion(scope) ? t(`place.regions.${scope}`) : getState(scope)?.nome ?? 'São Paulo'; // i18n-exempt: proper noun

  /** What the biogas tabs say in a state or region whose calculation is still to come. */
  const pending = (onMonitor: () => void) => (monitorOnly && !country ? <NotCalculated scope={scope} onMonitor={onMonitor} /> : undefined);
  const missingCrops = monitorOnly && !country
    ? { codes: bz.missingCrops, why: isRegion(scope) ? t('panel.none_in_region') : t('panel.none_in', { uf: place ?? '' }) }
    : undefined;

  const activeBasemap = BASEMAPS[basemap];

  // Brazil: the place window's content (the Monitor's side panel, embedded) and
  // the jump to São Paulo the scope's muted controls offer.
  const brazilArea = bz.selectedArea;
  const shownBrazilArea = brazilArea ?? lastBrazilArea;
  // Brasil's hover label: the feedstock's value when one is painted, the bbp view's otherwise.
  const feedData = paintedFeed;
  // What the Monitor paints, by name, from the answer on screen: while the next loads, the words stay with the colours.
  const monitorData = paintedMap;
  const paintedName = !monitorData
    ? ''
    : 'crop' in monitorData
      ? cropTitle({ crop: monitorData.crop, qty: monitorData.metric, year: null, source: monitorData.source })
      : isFeedstock(monitorData.variable) ? tBar(`feedstock.${monitorData.variable}`) : monitorData.variable;
  const brazilTooltip = changed
    ? (code: string) => {
        const unit = bz.unitsByCode.get(code);
        const name = bz.areaName(unit, code) + (unit?.uf && bz.state.level !== 'uf' ? ` (${unit.uf})` : '');
        const value = changed.values[code];
        return typeof value === 'number' ? `${name}: ${yearAmount.signed(value)} ${yearAmount.unit}` : `${name}: ${tYears('change_legend.novalue')}`;
      }
    : feedData
    ? (code: string) => {
        const unit = bz.unitsByCode.get(code);
        const name = bz.areaName(unit, code) + (unit?.uf ? ` (${unit.uf})` : '');
        const value = feedData.values[code];
        const unitWord = tBar.has(`units.${feedData.unit}`) ? tBar(`units.${feedData.unit}`) : feedData.unit;
        return value === null || value === undefined ? `${name}: ${tBar('no_data')}` : `${name}: ${formatNumber(value)} ${unitWord}`;
      }
    : (code: string) => bz.tooltip(code, paintedCrop);
  const brazilPanel = (embedded: { onMinimize?: () => void }) =>
    shownBrazilArea && paintedFeed ? (
      <FeedstockPanel
        embedded={{ headingId: PROFILE_TITLE_ID, minimizeLabel: t('info.fold'), ...embedded }}
        variable={paintedFeed.variable}
        data={paintedFeed}
        area={shownBrazilArea}
        place={tMonitor('panel.place_municipality', {
          uf: shownBrazilArea.uf ?? '',
          rgint: bz.rgintName.get(shownBrazilArea.rgint ?? '') ?? shownBrazilArea.rgint ?? '',
        })}
        unitsByCode={bz.unitsByCode}
        onSelect={(code) => pickBrazil(code, undefined, undefined, 'profile')}
        onClose={closePlace}
      />
    ) : shownBrazilArea && bz.release !== null ? (
      <SidePanel
        embedded={{ headingId: PROFILE_TITLE_ID, minimizeLabel: t('info.fold'), ...embedded }}
        release={bz.release}
        state={asPainted(bz.state)}
        area={shownBrazilArea}
        rgintName={bz.rgintName.get(shownBrazilArea.rgint ?? '')}
        map={paintedCrop}
        unitsByCode={bz.unitsByCode}
        preliminaryYears={bz.preliminaryYears}
        hovered={bz.hovered}
        onHover={bz.setHovered}
        onSelect={(code) => pickBrazil(code, undefined, undefined, 'profile')}
        onClose={closePlace}
      />
    ) : null;
  const toSaoPaulo = () => handleScopeChange(SAO_PAULO_UF);

  // SP and MG with a crop painted: a click shows the crop's data for the
  // municipality (value, PAM series, rank in its state), the Monitor's side
  // panel inside the same window, and a way back to its biogas profile that
  // keeps the municipality. The rank runs over the scope's own municipalities.
  // Built only while a crop is painted and a municipality picked (no hook here:
  // this part of the render runs after the loading returns).
  const cropUnits = new Map<string, AreaProps>();
  if (!monitorOnly && (cropMap.active || feed.active) && pickedCode) {
    (data?.features ?? []).forEach((feature) => {
      const code = feature.properties?.ibge_code;
      if (code == null || code === '') return;
      const key = String(code);
      cropUnits.set(key, {
        level: 'municipality',
        code: key,
        name: feature.properties.name,
        uf: key.startsWith('31') ? 'MG' : 'SP', // i18n-exempt: UF abbreviations
        rgint: feature.properties.intermediate_region,
      });
    });
  }
  const cropArea = pickedCode && !monitorOnly && !measured && (cropMap.active || feed.active) ? cropUnits.get(pickedCode) : undefined;
  const pickCropUnit = (code: string) => {
    const feature = data?.features.find((f) => String(f.properties?.ibge_code) === code);
    if (feature) pickByReader(feature as MunicipalityFeature, true, 'profile');
  };
  const biogasProfileLink = (
    <div className="border-t border-line px-4 py-3">
      <button
        type="button"
        onClick={clearCrop}
        className="min-h-11 text-sm text-terra-600 underline underline-offset-2 focus-ring"
      >
        {t('monitor_bar.biogas_profile')}
      </button>
    </div>
  );
  const cropPanel = (embedded: { onMinimize?: () => void }) =>
    cropArea && feedShown ? (
      paintedFeed ? (
        <div>
          <FeedstockPanel
            embedded={{ headingId: PROFILE_TITLE_ID, minimizeLabel: t('info.fold'), ...embedded }}
            variable={paintedFeed.variable}
            data={paintedFeed}
            area={cropArea}
            place={tMonitor('panel.place_municipality', { uf: cropArea.uf ?? '', rgint: cropArea.rgint ?? '' })}
            unitsByCode={cropUnits}
            onSelect={pickCropUnit}
            onClose={closePlace}
          />
          {biogasProfileLink}
        </div>
      ) : null
    ) : cropArea && cropMap.release !== null ? (
      <div>
        <SidePanel
          embedded={{ headingId: PROFILE_TITLE_ID, minimizeLabel: t('info.fold'), ...embedded }}
          release={cropMap.release}
          state={asPainted(cropState(cropMap.pick))}
          area={cropArea}
          rgintName={cropArea.rgint}
          map={paintedCrop}
          unitsByCode={cropUnits}
          preliminaryYears={cropMap.preliminaryYears}
          hovered={null}
          onHover={() => undefined}
          onSelect={pickCropUnit}
          onClose={closePlace}
        />
        {biogasProfileLink}
      </div>
    ) : null;

  const cardData = { features: data?.features ?? [], scenario: mapScenario, siting: sitingIndicators, sitingState: figureState(siting) };
  const featureOf = (code: string) => data?.features.find((f) => String(f.properties?.ibge_code) === code);
  // The calculator takes a São Paulo municipality and an activity: nothing else goes along, and a point outside every outline names none.
  const plantCalculator = () => {
    const at = gatherFeature;
    if (!at || (gatherPoint && !geometryContains(at.geometry as Parameters<typeof geometryContains>[0], gatherPoint.lng, gatherPoint.lat))) return null;
    const props = at.properties as unknown as Record<string, unknown>;
    const residues = (Object.keys(RESIDUE_ACTIVITY) as ProfileResidues[number]['key'][]).map((key) => {
      const n4 = props[`ch4_cp2b_n4_${key}_m3_year`];
      return { key, n4: typeof n4 === 'number' ? n4 : null } as ProfileResidues[number];
    });
    return calculatorHref({ ibge: String(at.properties.ibge_code), residues });
  };
  const gatherKm = gatherFeature && sitingIndicators ? sitingIndicators[String(gatherFeature.properties.ibge_code)]?.pipeline_km ?? null : null;

  // The short card of the picked place, for whatever the map paints.
  const placeCard = (sheet: boolean) => {
    // The change ends in the latest year, so that is the year the card tells.
    const shown = changed && monitorView?.latest ? monitorView.latest : monitorData;
    const shownCrop = shown && 'crop' in shown ? shown : undefined;
    const shownFeed = shown && 'variable' in shown ? shown : undefined;
    const actions = { onOpenProfile: () => showPlaceView('profile'), onClose: closePlace, sheet };
    const area = monitorOnly ? shownBrazilArea : cropArea;
    if (area && feedShown && feedShownPick.variable) {
      return (
        <FeedstockResult
          variable={feedShownPick.variable}
          data={shownFeed}
          area={monitorOnly ? { ...area, name: bz.areaName(area, area.code) } : area}
          unitsByCode={monitorOnly ? bz.unitsByCode : cropUnits}
          {...actions}
        />
      );
    }
    if (monitorOnly) {
      // A state clicked on the country's map can be opened as a place of its own.
      const stateOfUnit = country && area?.level === 'uf' ? BRAZIL_STATES.find((s) => s.sigla === area.code)?.code : undefined;
      return area && bz.release !== null ? (
        <CropResult
          release={bz.release}
          state={asPainted(bz.state)}
          area={area}
          name={bz.areaName(area, area.code)}
          map={shownCrop}
          failed={Boolean(bz.values.error)}
          unitsByCode={bz.unitsByCode}
          preliminaryYears={bz.preliminaryYears}
          satelliteYears={bz.crops.data?.crops.find((c) => c.code === asPainted(bz.state).crop)?.years.mapbiomas}
          onSeeState={stateOfUnit ? () => handleScopeChange(stateOfUnit) : undefined}
          {...actions}
        />
      ) : null;
    }
    if (!sheet && measured && selectedMunicipality && pickedCode) {
      const code = pickedCode;
      return (
        <MunicipalityCard
          feature={selectedMunicipality}
          {...cardData}
          onCompare={() => {
            selectTool('compare');
            setComparePair([code]);
            setCompareFull(false);
          }}
          onProject={() => {
            openTab('project');
            setGatherHub(code);
          }}
          onOpenProfile={actions.onOpenProfile}
          onClose={closePlace}
        />
      );
    }
    if (area && cropMap.release !== null) {
      return (
        <CropResult
          release={cropMap.release}
          state={asPainted(cropState(cropMap.pick))}
          area={area}
          name={area.name ?? area.code}
          map={shownCrop}
          failed={Boolean(cropMap.values.error)}
          unitsByCode={cropUnits}
          preliminaryYears={cropMap.preliminaryYears}
          satelliteYears={cropMap.crops.find((c) => c.code === asPainted(cropState(cropMap.pick)).crop)?.years.mapbiomas}
          {...actions}
        />
      );
    }
    if (!selectedMunicipality) return null;
    // The feature the map paints (its scenario and filters applied), not the one a link or the search picked.
    const painted = ((scaledData ?? data)?.features.find((f) => String(f.properties?.ibge_code) === pickedCode) ?? selectedMunicipality) as MunicipalityFeature;
    return (
      <BiogasResult
        municipality={painted}
        features={data?.features ?? []}
        metric={displayMetric}
        scenario={mapScenario}
        biomassType={biomassType}
        selectedResidues={selectedResidues}
        {...actions}
      />
    );
  };

  // A pick the scope cannot paint (planted forest in Brasil) waits in the hook; the controls show what is painted.
  const feedBinding = { pick: feed.active ? feed.pick : { variable: null, year: null }, years: feed.years, off: feed.off, onChange: pickFeed };
  // The Biomass Monitor's controls, bound to the scope's view: Brasil's (bz, always a crop) or SP/MG's
  // (cropMap, a crop or none).
  const barBinding = monitorOnly
    ? {
        crops: bz.crops.data?.crops ?? [],
        missingCrops,
        pick: { crop: bz.state.crop, qty: bz.state.qty, year: bz.state.year, source: bz.state.source } as CropPick,
        monitorHref: feed.active ? undefined : `/monitor?${serializeState(bz.state)}`,
        hasSatellite: bz.hasSatellite,
        hasRatio: bz.hasRatio,
        years: bz.years,
        preliminaryYears: bz.preliminaryYears,
        allowNone: false,
        loading: !bz.crops.data,
        onOpen: () => undefined,
        onChange: (patch: Partial<CropPick>) => {
          setPlaying(false);
          if (patch.crop) clearFeed();
          bz.update({
            ...(patch.crop ? { crop: patch.crop } : {}),
            ...(patch.qty ? { qty: patch.qty } : {}),
            ...(patch.year !== undefined && patch.year !== null ? { year: patch.year } : {}),
            ...(patch.source ? { source: patch.source } : {}),
          });
        },
        onClear: () => undefined,
        feed: feedBinding,
      }
    : {
        crops: cropMap.crops,
        pick: cropMap.pick,
        monitorHref: cropMap.active && !feed.active ? `/monitor?${serializeState({ ...cropState(cropMap.pick), area: pickedCode })}` : undefined,
        hasSatellite: cropMap.hasSatellite,
        hasRatio: cropMap.hasRatio,
        years: cropMap.years,
        preliminaryYears: cropMap.preliminaryYears,
        allowNone: true,
        loading: cropMap.cropsLoading,
        onOpen: cropMap.open,
        onChange: pickCrop,
        onClear: clearCrop,
        feed: feedBinding,
      };

  // The Biomass Monitor's key in MapLegend's look, in every scope. Brasil keeps the bbp key only
  // while there is nothing to classify yet (loading, error, a view the release cannot serve).
  const changeLegend = changed && monitorData && monitorYears.span ? (
    <ChangeLegend
      map={changed}
      unit={monitorData.unit}
      title={tYears('change_of', { name: paintedName })}
      scopeLabel={[yearAmount.unit, tYears('range', { from: monitorYears.span[0], to: monitorYears.span[1] })].join(', ')}
      note={monitorData.source === 'snis' ? tYears('snis_note') : undefined}
    />
  ) : null;
  const brazilLegend =
    changeLegend ?? (paintedFeed ? (
      <CropLegend
        map={paintedFeed}
        colors={cropColors}
        title={feedTitle(paintedFeed)}
        scopeLabel={country ? tMonitor('levels_long.brazil') : placeName}
        noValueLabel={tBar('no_data')}
      />
    ) : paintedCrop && !paintedCrop.unavailable ? (
      <CropLegend
        map={paintedCrop}
        colors={cropColors}
        title={cropTitle({ crop: paintedCrop.crop, qty: paintedCrop.metric, year: paintedCrop.year, source: paintedCrop.source })}
        scopeLabel={country ? tMonitor('levels_long.brazil') : placeName}
      />
    ) : (
      <BbpLegend
        state={bz.state}
        map={paintedCrop}
        error={bz.values.error}
        hidden={bz.hidden}
        onToggleClass={bz.toggleClass}
        onShowAll={bz.showAllClasses}
      />
    ));
  const spCropLegend =
    cropFill && changeLegend ? changeLegend : cropFill && paintedFeed ? (
      <CropLegend map={paintedFeed} colors={cropColors} title={feedTitle(paintedFeed)} scopeLabel={placeName} noValueLabel={tBar('no_data')} />
    ) : cropFill && paintedCrop ? (
      <CropLegend map={paintedCrop} colors={cropColors} title={cropTitle({ crop: paintedCrop.crop, qty: paintedCrop.metric, year: paintedCrop.year, source: paintedCrop.source })} scopeLabel={placeName} />
    ) : null;

  // A municipality from the place control. In the state on screen it goes to the open tool, as a click
  // does; anywhere else the map goes to its state, where it opens.
  const openMunicipality = (code: string) => {
    const uf = ufOf(code);
    if (uf !== scope) {
      revealProfile.current = true;
      setPlaceView('card');
      handleScopeChange(uf, code);
      return;
    }
    if (monitorOnly) {
      if (bz.state.area !== code) newHistoryEntry();
      pickBrazil(code);
      return;
    }
    const feature = featureOf(code) as MunicipalityFeature | undefined;
    if (!feature) {
      // The collection is still on its way: opened when it is in.
      if (!data && pendingPick.current !== code) {
        newHistoryEntry();
        pendingPick.current = code;
      }
      return;
    }
    switch (activeTool) {
      case 'compare':
        if (toolAccess !== 'allowed') return;
        if (!comparePair.includes(code)) newHistoryEntry();
        searchCompare(code);
        return;
      case 'gather': {
        // The plant goes to the municipality's centre.
        const centre = centroidOf(feature);
        if (toolAccess === 'allowed' && centre) {
          if (gatherPoint?.lat !== centre.lat || gatherPoint.lng !== centre.lng) newHistoryEntry();
          setGatherHub(null);
          setGatherPoint({ lat: centre.lat, lng: centre.lng });
        }
        return;
      }
      case 'similar':
        if (toolAccess !== 'allowed') return;
        if (similarOf !== code) newHistoryEntry();
        pickSimilar(code);
        return;
      case 'cross':
        // Not in the link, so no entry. Its cell is marked, and the map outlines it and goes there.
        setCrossPick(code);
        setFitKey((k) => k + 1);
        return;
      default:
        if (activeTool || pickedCode !== code) newHistoryEntry();
        if (activeTool) closeTool();
        pickByReader(feature, true);
    }
  };
  const pickedUnit = monitorOnly
    ? brazilArea?.level === 'municipality' ? { code: brazilArea.code, name: bz.areaName(brazilArea, brazilArea.code) } : null
    : highlighted ? { code: String(highlighted.properties.ibge_code), name: highlighted.properties.name } : null;
  const placeControl = {
    scope,
    picked: pickedUnit,
    monitor: MONITOR_ENABLED,
    fallback: knownMunicipalities,
    onScope: (next: MapScope) => handleScopeChange(next),
    onMunicipality: openMunicipality,
    onClear: () => {
      if (crossOn) setCrossPick(null);
      else if (pickedCode !== null) closePlace();
    },
  };
  // ── The legends ─────────────────────────────────────────────────────────
  /* Typology / regime legend — BETA. Counts come from the rows actually
            painted, not from a hardcoded list and not from the whole table: the
            old K4 legend hardcoded four totals that no longer matched anything
            the map was showing, and counting the full SP+MG table reintroduced
            the same disagreement one scope down — SP showed "Pecuário 599" over
            a map that is overwhelmingly sugarcane (SP's real split is 354
            cana / 77 pecuário). Click a class to isolate it. */
  const typologyLegend = !monitorOnly && isTypologyMode && !fillHiddenByTool && Object.keys(typologyMap).length > 0 && (() => {
          const isTip = colorMode === 'tipologia';
          const order = isTip ? TIPOLOGIA_ORDER : REGIME_ORDER;
          const colors: Record<string, string> = isTip ? TIPOLOGIA_COLORS : REGIME_COLORS;
          const counts = new Map<string, number>();
          activeStateData.features.forEach((feature) => {
            const row = typologyMap[String(feature.properties?.ibge_code ?? '')];
            if (!row) return;
            // regime_harm, not regime: the latter is the arithmetic-mean
            // classification that #213 withdrew. Null outside SP, and those
            // municipalities simply do not count toward any class.
            const key = isTip ? row.tipologia : row.regime_harm;
            if (!key) return;
            counts.set(key, (counts.get(key) ?? 0) + 1);
          });
          // Nothing classified in this scope — render no legend rather than an
          // empty framed box.
          if (counts.size === 0) return null;

          return (
            <div className="bg-white px-3 py-2 map-card rounded-xl border border-line text-xs max-w-[15rem]">
              <p className="font-semibold text-gray-900 mb-1.5 flex items-center gap-1.5">
                {t(isTip ? 'colorModes.tipologia' : 'colorModes.regime')}
                <span className="bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">{tCommon('badge.beta')}</span>
              </p>
              {order.filter((label) => counts.has(label)).map((label) => {
                const on = highlightClass === label;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setHighlightClass(on ? null : label)}
                    className={`flex w-full items-center gap-2 px-1 py-0.5 text-left transition-colors ${
                      on ? 'bg-gray-100 font-semibold' : 'hover:bg-gray-50'
                    }`}
                  >
                    <span className="w-3 h-3 flex-shrink-0" style={{ backgroundColor: colors[label] }} />
                    <span className="text-gray-800 truncate">{typologyLabel(isTip, label)}</span>
                    <span className="text-gray-500 ml-auto pl-2 tabular-nums">{counts.get(label)}</span>
                  </button>
                );
              })}
              {highlightClass && (
                <button
                  type="button"
                  onClick={() => setHighlightClass(null)}
                  className="mt-1 w-full border-t border-gray-100 pt-1 text-[10px] font-semibold text-terra-800 hover:underline"
                >
                  {t('colorModes.clear_filter')}
                </button>
              )}
            </div>
          );
        })();
  // C/N profile: shown when the cn_profile colour mode is active.
  const cnLegend = !monitorOnly && colorMode === 'cn_profile' && (
          <div className="bg-paper px-3 py-2 map-card rounded-xl border border-line text-xs">
            <p className="font-semibold text-gray-700 mb-1.5">{t('cnLegend.title')}</p>
            {CN_LEGEND_ROWS.map(({ color, labelKey }) => (
              <div key={labelKey} className="flex items-center gap-2 py-0.5">
                <span className="w-3 h-3 flex-shrink-0" style={{ backgroundColor: color }} />
                <span className={labelKey === 'optimal' ? 'font-semibold text-gray-900' : 'text-gray-700'}>
                  {t(`cnLegend.${labelKey}`)}
                </span>
              </div>
            ))}
          </div>
        );
  // With Cruzar open to an approved account the reading sits in its window
  // instead; anyone else sees the window's gate, so the map keeps its key.
  const analysisLegend = !monitorOnly && showMunicipalityFill && analysisView && !(crossOn && (registryShown || toolAccess === 'allowed')) && visualizationMode === 'choropleth' && (
            <BivariateLegend
              view={analysisView}
              result={analysisResult}
              loading={analysisWaiting && !analysisFailed}
              failed={analysisFailed}
              palette={daltonic ? 'cvd' : 'default'}
              stateLabel={placeName}
              onClose={() => handleAnalysisChange(null)}
            />
        );
  const scaleLegend = spCropLegend ?? (<MapLegend displayMetric={displayMetric} daltonic={daltonic} showNationalBeta={showNationalBeta} scenario={mapScenario} scaleBreaks={scaleBreaks} scopeLabel={placeName} betaScope={isMgScope} perYear={measured} empty={scopeFeatures.length > 0 && panelTotal.counted === 0} />);
  // The phones' legend button wears the colours it opens.
  const monitorRamp = paintedCrop?.unit === '1' ? RATIO_RAMP : BBP_RAMP;
  const chipRamp = changed
    ? `linear-gradient(to right, ${Object.values(CHANGE_COLORS).reverse().join(',')})`
    : spCropLegend ? monitorRamp : `linear-gradient(to right, ${getMetricSpec(displayMetric).ramp.join(',')})`;
  const magnitudeLegend = (
            <MagnitudeLegend
              view={visualizationMode === 'symbols' ? 'symbols' : 'dots'}
              metric={displayMetric}
              biomassType={biomassType}
              selectedResidues={selectedResidues}
              amount={amountMetric}
              facts={dotsView ?? symbolsView ?? { sectors: [], unsplit: 0, count: 0 }}
              dotValue={dotsView?.dotValue}
              maxValue={symbolsView?.maxValue}
            />
  );
  // Every layer drawn with a symbol, so the legend explains all of them and only them.
  const shownLayerIds = visibleLayerIds.filter((id) => !monitorOnly || BRAZIL_LAYER_IDS.has(id));
  const keyedLayerIds = shownLayerIds.filter(hasSymbolKey);
  const shownNational = NATIONAL_INFRA_LAYERS.filter(({ id }) => BRAZIL_LAYER_IDS.has(id) && visibleLayerIds.includes(id));
  const paintsScale = !monitorOnly && showMunicipalityFill && !analysisShown && visualizationMode !== 'clusters';
  // From md up they stack in one place: the painted scale first, then what is drawn over it.
  const mainLegend = monitorOnly
    ? brazilLegend
    : analysisLegend || (paintsScale ? (visualizationMode !== 'choropleth' ? magnitudeLegend : colorMode === 'biogas' ? scaleLegend : null) : null);
  const hasLegend = Boolean(mainLegend || typologyLegend || cnLegend || keyedLayerIds.length > 0 || (showMapBiomasLegend && !monitorOnly));
  const legendSource = !measured && feedShown && feedShownPick.variable
    ? tBar(`sources.${feedstockSource(feedShownPick.variable)}`)
    : monitorOnly || spCropLegend
      ? tBar(MONITOR_SOURCE[paintedCrop?.source ?? (monitorOnly ? bz.state.source : cropMap.pick.source)])
      : undefined;
  const legendDock = desktop && hasLegend ? (
    <MapLegendDock open={legendOpen} onOpenChange={setLegendOpen} source={mainLegend ? legendSource : undefined} sourceLayer={mainLegend && !analysisLegend ? 'municipalities' : undefined}>
      {mainLegend}
      {typologyLegend}
      {cnLegend}
      {keyedLayerIds.length > 0 && <BiomassLayerLegend layerIds={keyedLayerIds} />}
      {showMapBiomasLegend && !monitorOnly && <MapBiomasLegend visible />}
    </MapLegendDock>
  ) : null;

  // ── The docked panel (md up) ────────────────────────────────────────────
  // On phones the ribbon, the menu and the sheet hold the same controls.
  const monitorPaints = monitorOnly || cropFill ? paintedMap : undefined;
  const monitorOn: MonitorSource | null = !monitorPaints
    ? null
    : monitorPaints.source === 'mapbiomas'
      ? { key: null, label: ('source_label' in monitorPaints && monitorPaints.source_label) || LAND_COVER_SOURCE, year: monitorPaints.year }
      : { key: monitorPaints.source === 'snis' ? 'snis' : monitorPaints.source === 'ibge_ppm' ? 'ibge_ppm' : 'ibge_pam', year: monitorPaints.year, alongside: monitorPaints.source === 'ratio' ? LAND_COVER_SOURCE : undefined };
  const backToPotential = () => {
    clearCrop();
    openTab('potential');
  };
  // The Monitor did not answer: said where its controls are, with a way to ask again.
  const monitorError = feed.error ?? (monitorOnly ? null : cropMap.error);
  // Cruzar is where a question is read: open it, then choose.
  const openQuestion = (ref: MapAnalysisRef | null) => {
    if (!crossOn) selectTool('cross');
    handleAnalysisChange(ref);
  };
  const scenarioLabel = t(isServedScenario(mapScenario) ? `scenario_${mapScenario}` : 'scenario_real');
  const ranking: RankingPanelProps = {
    rows: rankingOn && !gatherOn ? ranked : NO_ROWS,
    measure: rankBy,
    onMeasure: setRankBy,
    picked: compareBrief ? comparePair[comparePair.length - 1] ?? null : pickedCode,
    onPick: (code) => {
      const feature = featureOf(code);
      if (!feature) return;
      if (compareBrief) { if (toolAccess === 'allowed') searchCompare(code); return; }
      pickByReader(feature as MunicipalityFeature, true);
    },
    loading: !data || !rankingOn,
    place: placeName,
    national: monitorOnly,
    onJump: toSaoPaulo,
  };
  const dock = isMounted && desktop && (
    <DesktopLeftPanel
      place={placeName}
      national={monitorOnly}
      pending={pending(() => openTab('monitor'))}
      tab={panelTab}
      onTabChange={openTab}
      folded={panelFolded}
      onFoldedChange={setPanelFoldedPick}
      onOpenExport={() => setShowExport(true)}
      // The tour describes the CP2B map: from Brazil it opens in São Paulo (MapTour's prepare).
      guide={<MapTourButton rail />}
      potential={{
        displayMetric,
        onDisplayMetricChange: handleDisplayMetricChange,
        biomassType,
        onBiomassTypeChange: handleBiomassTypeChange,
        selectedResidues,
        onResiduesChange: handleResiduesChange,
        scenario: mapScenario,
        onScenarioChange: setMapScenario,
        visualizationMode,
        onVisualizationModeChange: handleVisualizationModeChange,
        daltonic,
        onToggleDaltonic: toggleDaltonic,
        enabledCategories: availableResidueCategories,
        unavailableResidues: isMgScope ? MG_DISABLED_RESIDUES : undefined,
        scopeUf: isMgScope ? 'MG' : 'SP',
        residuesWithoutMetric,
        total: data && !monitorOnly ? panelTotal : undefined,
        totalMunicipalities: activeScopeTotal,
        betaMunicipalityCount: !isMgScope && showNationalBeta ? betaCount : 0,
        painting: cropFill
          ? { what: paintedFeed ? feedTitle(paintedFeed) : cropTitle(paintedCrop ? { crop: paintedCrop.crop, qty: paintedCrop.metric, year: paintedCrop.year, source: paintedCrop.source } : cropMap.pick), onBack: clearCrop }
          : undefined,
        onJump: monitorOnly ? toSaoPaulo : undefined,
      }}
      monitor={MONITOR_ENABLED ? {
        uf: place,
        place: placeName,
        crops: barBinding.crops,
        missingCrops: missingCrops?.codes,
        pick: barBinding.pick,
        years: barBinding.years,
        preliminaryYears: barBinding.preliminaryYears,
        hasSatellite: barBinding.hasSatellite,
        hasRatio: barBinding.hasRatio,
        monitorHref: barBinding.monitorHref,
        loading: barBinding.loading,
        onChange: barBinding.onChange,
        feed: feedBinding,
        level: country ? { value: bz.state.level, onChange: (level) => bz.update({ level, area: null }) } : undefined,
        prelim: country ? { on: bz.state.prelim, onToggle: () => bz.update({ prelim: !bz.state.prelim }) } : undefined,
        empty: !country && !holding && paintedMap?.counts?.with_value === 0,
        onBack: !monitorOnly && (cropMap.active || feed.active) ? backToPotential : undefined,
        notice: (
          <>
            {monitorOnly && <BrazilNotice view={bz} />}
            {monitorError && <StateNote error={monitorError} onRetry={feed.error ? undefined : cropMap.retry} />}
          </>
        ),
        // The panel names the pick: its total and bars wait for it.
        time: { info: holding ? { ...monitorYears, total: null, bars: [], partial: false, loading: true, span: changeOn ? null : monitorYears.span } : monitorYears, change: changeOn, onChangeMode: showChange, playing, onPlay: playYears },
      } : undefined}
      scenarioLabel={scenarioLabel}
      ranking={ranking}
      project={{
        ...plantChoices,
        access: toolAccess,
        national: monitorOnly,
        noBiomethane: gatherOn && Boolean(data) && !measured,
        place: gatherAt && gatherFeature ? `${gatherPlace}, ${ufAbbreviation(String(gatherFeature.properties.ibge_code)) ?? ''}` : null,
        radius: gatherRadius,
        onRadius: setGatherRadius,
        onTruck: () => {
          setPanelTab('analyses');
          selectTool('truck');
        },
        onJump: toSaoPaulo,
      }}
      layers={{
        layers: monitorOnly ? brazilLayers : namedLayers,
        onLayerToggle: handleLayerToggle,
        scope: place ?? SCOPE_BRAZIL,
        basemap,
        onBasemapChange: setBasemap,
        opacity,
        onOpacityChange: handleOpacityChange,
      }}
      analyses={{
        uf: biogasUf,
        tools: toolsOnOffer,
        activeTool,
        // Reunir's controls are Projeto's tab.
        onTool: (tool) => (tool === 'gather' ? openTab('project') : selectTool(tool)),
        activeQuestion: analysisShown,
        onQuestion: openQuestion,
        registry: registryViews,
        colorMode,
        onColorMode: setColorMode,
        onJump: monitorOnly ? toSaoPaulo : undefined,
      }}
      sources={{
        layerIds: namedLayers.filter((l) => !monitorOnly || BRAZIL_LAYER_IDS.has(l.id)).map((l) => l.id),
        visibleLayerIds: shownLayerIds,
        potentialOn: paintsScale && !cropFill,
        monitorOn,
        truckOn,
      }}
    />
  );
  return (
    <div className="flex w-full h-full">
      {/* ── The docked panel (md up): beside the map, never over it. The wrapper holds its space
          while it loads, so the map does not jump. Brazil: the same panel, with its own contents. ── */}
      <div className={`hidden h-full shrink-0 md:block ${panelFolded ? DOCK_WIDTH_CLASS.folded : DOCK_WIDTH_CLASS.open}`}>
        {dock}
      </div>

      {/* ── Map area: what the panel leaves; the search, the zoom and one result float over it ── */}
      {/* `isolate` keeps Leaflet's internal panes (z-index 400–700) inside their
          own stacking context. Without it they escape into the page's root
          context — no ancestor here creates one — and outrank the sticky header
          at z-50: the header's account dropdown rendered correctly but was
          painted over by the map, leaving a few visible pixels and no reachable
          "sign out". */}
      <div
        className="map-area relative isolate h-full min-w-0 flex-1"
        style={{
          // What floats over the map's left: the legend box while it is open. Set from md up,
          // it also tells the framing code (fitPadding) that a narrow map is still a desktop's.
          ...(desktop ? { '--map-left-clear': `${legendDock && legendOpen ? LEGEND_CLEAR : 0}px` } : {}),
          // Only while a place is open: otherwise everything keeps its own right margin.
          ...(rightClear > 0 ? { '--map-right-clear': `${rightClear}px` } : {}),
        } as React.CSSProperties}
      >
        {/* ── The picked place (md up): the short card, or the full profile in the same slot.
            Brazil: the picked unit, with the same rules. ── */}
        {isMounted && placeOpen && (monitorOnly ? brazilArea !== undefined : selectedMunicipality !== null) && (
          placeView === 'card' ? placeCard(false) : (
            <MapInfoWindow>
              {monitorOnly
                ? brazilPanel({ onMinimize: () => showPlaceView('card') })
                : cropPanel({ onMinimize: () => showPlaceView('card') }) ?? (
                  <MunicipalityProfilePanel
                    embedded
                    onMinimize={() => showPlaceView('card')}
                    municipality={selectedMunicipality}
                    onClose={closePlace}
                    visible
                    metric={displayMetric}
                    scenario={mapScenario}
                    features={data?.features}
                  />
                )}
            </MapInfoWindow>
          )
        )}
        {/* Municípios: two places side by side. Closing goes back to the first one's card. */}
        {isMounted && compareBrief && (
          <CompareCard
            pair={comparePair.map(featureOf).filter((f): f is MunicipalityFeature => f !== undefined)}
            access={toolAccess}
            {...cardData}
            onFull={() => setCompareFull(true)}
            onClose={() => {
              const first = comparePair[0] ? featureOf(comparePair[0]) : undefined;
              closeTool();
              if (first) pickByReader(first as MunicipalityFeature);
            }}
          />
        )}
        {/* Projeto: the plant's answer. Closing takes the plant off the map; the tab waits for another click. */}
        {isMounted && desktop && !monitorOnly && gatherOn && gatherAt && gatherPlan && (
          <ProjectCard
            place={gatherPlace}
            radius={gatherRadius}
            plan={gatherPlan}
            pipelineKm={siting.data || siting.isError ? gatherKm : undefined}
            calculatorHref={plantCalculator()}
            onClose={() => {
              setGatherPoint(null);
              setGatherHub(null);
              if (panelTab !== 'project') closeTool();
            }}
          />
        )}
        {/* Nothing picked and no tool open: the Monitor says who is largest, or who changed most. The largest ratio is no answer to that. */}
        {isMounted && desktop && !placeOpen && !activeTool && !analysisShown && monitorData && monitorData.unit !== '1' && (monitorOnly ? bz.unitsByCode.size > 0 : cropFill) && (
          <MonitorTopCard
            what={paintedName}
            unit={monitorData.unit}
            level={monitorData.level}
            values={monitorData.values}
            year={monitorData.year}
            changed={changed}
            span={monitorYears.span}
            nameOf={(code) => {
              if (!monitorOnly) return data?.features.find((f) => String(f.properties?.ibge_code) === code)?.properties.name ?? code;
              const unit = bz.unitsByCode.get(code);
              return bz.areaName(unit, code) + (unit?.uf && monitorData.level !== 'uf' ? `, ${unit.uf}` : '');
            }}
            onPick={(code) => {
              if (monitorOnly) return pickBrazil(code);
              const feature = data?.features.find((f) => String(f.properties?.ibge_code) === code);
              if (feature) pickByReader(feature as MunicipalityFeature, true);
            }}
          />
        )}
        {legendDock}

        {/* Data-issue banner: floats over the (always-rendered) base map.
            Keeps the raw error message + reload affordance the old
            full-screen card had, without hiding the map. */}
        {!monitorOnly && (error || noData) && (
          <div
            role="alert"
            className="surface-light absolute top-16 left-1/2 z-[1001] w-[min(92%,560px)] -translate-x-1/2 border border-line border-l-2 border-l-terra-900 bg-paper p-4 shadow-xl md:top-16"
          >
            <div className="flex items-start gap-3">
              <CircleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-terra-900" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-terra-900">
                  {error ? t('errors.loadingError') : t('errors.noData')}
                </p>
                {error && (
                  <p className="mt-1 break-words font-mono text-xs text-ink-muted">
                    {error.message}
                  </p>
                )}
              </div>
              <button
                onClick={() => window.location.reload()}
                className="btn-secondary shrink-0 px-4 py-2 text-sm"
              >
                {error ? t('errors.reloadPage') : t('errors.tryAgain')}
              </button>
            </div>
          </div>
        )}

        {/* SP's collection loading after a map opened in Brazil. */}
        {!monitorOnly && loading && (
          <p
            role="status"
            className="surface-light absolute top-16 left-1/2 z-[1001] flex -translate-x-1/2 items-center gap-2 rounded-lg border border-line-strong bg-paper px-3 py-2 text-sm text-ink"
          >
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {t('loading.title')}
          </p>
        )}

        {/* ── Biomass Monitor ribbon — phones only. From md up the docked
            panel has its Monitor tab. Both carry the tour's
            "map-themes" anchor; the tour points at whichever is on screen. With the Monitor off there is no
            ribbon, and no anchor: the tour's Monitor step is left out. ── */}
        {MONITOR_ENABLED && (
          <div data-tour="map-themes" className="absolute top-0 inset-x-0 z-[1002] md:hidden">
            {isMounted && (
              <BiomassMonitorBar
                {...barBinding}
                time={{ info: monitorYears, change: changeOn, onChangeMode: showChange }}
                onOpen={() => {
                  setRankingOn(false);
                  barBinding.onOpen();
                }}
              />
            )}
          </div>
        )}

        {/* ── The place and the search, one control. From md up it is in the site header
            (MapTopBar). Phones keep them in a row over the map, under the
            ribbon, with the tools, the basemap and the guide. ── */}
        {desktop ? (
          <MapTopBar>
            <PlaceBar {...placeControl} />
          </MapTopBar>
        ) : (
          <div ref={topRowRef} className="pointer-events-none absolute top-14 left-2 right-2 z-[1000] flex flex-nowrap items-start justify-between gap-2 [&>*]:pointer-events-auto">
            <div className="flex min-w-0 flex-1 flex-wrap items-start gap-2">
              <PlaceSheet {...placeControl} />
              {/* The click tools: each answers a click on the map in its own way.
                  Brazil: muted, labelled "SP e MG", one click goes to São Paulo. A state or region
                  without them keeps the row for its own name. */}
              {isMounted && (country || !monitorOnly) && (
                <div data-tour="map-tools">
                  <MapToolsMenu
                    tools={toolsOnOffer}
                    active={activeTool}
                    onSelect={selectTool}
                    scopeLock={monitorOnly ? { label: t('mapTools.scope_lock'), action: t('mapTools.scope_lock_action'), onJump: toSaoPaulo } : undefined}
                  />
                </div>
              )}
            </div>
            <div className="ml-auto flex shrink-0 items-start gap-2">
              {isMounted && (
                <div data-tour="map-basemap">
                  <BasemapControl value={basemap} onChange={setBasemap} />
                </div>
              )}
              {/* Opens Metaninho's guided tour at any time. */}
              {isMounted && <MapTourButton />}
            </div>
          </div>
        )}
        {/* Layer alerts (md up), at the map's top left. Status only: clicks go through to the map. */}
        {!monitorOnly && infrastructureAlerts.length > 0 && (
          <div className="pointer-events-none absolute left-3 top-3 z-[500] hidden max-w-xs space-y-2 md:block">{infraAlertCards}</div>
        )}

        {/* First visit: Metaninho offers the guided tour. */}
        {isMounted && (
          <MapTour
            prepare={monitorOnly ? toSaoPaulo : undefined}
            onShowTab={(tab) => {
              openTab(tab);
              // The guide only passes through the ranking: what comes next is about the reader's own map.
              if (tab !== 'municipalities' && tab !== 'project') setRankingOn(false);
              setPanelFoldedPick(false);
            }}
          />
        )}

        {/* Keyboard instructions for the interactive map (WCAG 2.1.1). */}
        <p id="map-keyboard-help" className="sr-only">{t(monitorOnly ? 'map_keyboard_help_br' : 'map_keyboard_help')}</p>

        {/* ARIA attributes live on a wrapper div: react-leaflet's MapContainer
            forwards unknown props to Leaflet's options, not the DOM. */}
        <div
          role="application"
          aria-label={country ? t('brazil.map_aria') : monitorOnly ? t('brazil.map_aria_place', { place: placeName }) : t('map_aria_label', { state: placeName })}
          aria-describedby="map-keyboard-help"
          className={`pilar-primary-map ${monitorOnly ? BBP_LAYER_CLASS : ''}`}
          style={MAP_CONTAINER_STYLE}
        >
        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          zoomControl={false}
          scrollWheelZoom={true}
          // Gentle wheel zoom. Leaflet rounds each wheel step UP to the next
          // zoomSnap, so with its defaults (snap 1, 60 px per level) one notch of
          // a mouse wheel moved two whole levels — the map grew 4x at once. With
          // a 0.1 snap and 300 px per level a notch moves about 0.3 of a level;
          // a trackpad, which sends many small deltas, glides. zoomDelta stays at
          // its default 1: it is the step of the +/− buttons and the keyboard, not
          // of the wheel. The canvas renderer draws fractional zoom fine.
          zoomSnap={0.1}
          wheelPxPerZoomLevel={300}
          // Canvas renderer: one <canvas> instead of one SVG node per polygon.
          // SVG re-transformed every municipality path on each zoom frame (the
          // source of the zoom stutter); canvas redraws once per frame and is
          // the required headroom for the national dataset — now 5,571 polygons
          // — until the MapLibre migration (roadmap §3.3).
          preferCanvas={true}
          style={MAP_CONTAINER_STYLE}
        >
          {/* Basemap — switchable (Mapa / Satélite / Terreno).
              The `key` forces a clean re-fetch when the source changes.
              Only satellite has a labels overlay (BasemapLabels): its imagery
              has no names. The other bases print their own, which show through
              the see-through fill; a second set would double every name. */}
          <TileLayer
            key={basemap}
            attribution={activeBasemap.attribution}
            url={activeBasemap.url}
            maxZoom={activeBasemap.maxZoom}
          />
          {activeBasemap.labelsUrl && (
            <BasemapLabels key={`${basemap}-labels`} url={activeBasemap.labelsUrl} maxZoom={activeBasemap.maxZoom} />
          )}

          {/* Metric scale bar (km only — imperial off). */}
          <ScaleControl position="bottomleft" imperial={false} metric={true} />
          <ZoomControl position={desktop ? 'bottomright' : 'bottomleft'} />

          <ScopeViewController center={mapCenter} zoom={mapZoom} trip={wholePlaceTrips} />
          <BackgroundClick
            onClick={(domEvent) => {
              // Outside any municipality: the full profile steps back to the short card. Tools read their own clicks.
              if (activeTool || (domEvent && domEvent === lastUnitEvent.current)) return;
              if (desktop) setPlaceView('card');
            }}
          />
          <MapResizeWatcher />
          <InfraPane />

          {/* Brazil: the bbp biomass layer in place of every CP2B layer. The
              basemap tiles stay; the layer draws no frame of its own. */}
          {monitorOnly && (
            <BbpBiomassLayer
              frame={false}
              geometry={bz.geometry.data}
              states={bz.states.data}
              values={paintedCrop}
              selected={bz.selectedCode}
              hovered={bz.hovered}
              display={bz.state.display}
              hidden={bz.hidden}
              // Clear of the result slot (md up), or of the top rows and the place sheet on phones.
              insets={desktop
                ? { left: 0, right: rightClear || SLOT_CLEAR, top: 64 }
                : { left: 0, right: 0, top: 170, bottomShare: BRAZIL_SHEET_SHARE }}
              label={country ? t('brazil.map_aria') : t('brazil.map_aria_place', { place: placeName })}
              oceanLabel=""
              gridLabel={bz.gridLabel}
              tooltip={brazilTooltip}
              onSelect={(code, domEvent) => pickBrazil(code, domEvent)}
              onHover={bz.setHovered}
              fillFor={brazilFill}
              opacity={opacity}
            />
          )}

          {/* Brasil: the national infrastructure layers over the bbp map (each is small; the
              largest is 1,712 transmission lines). */}
          {country && shownNational.map(({ id }) => (
            <InfrastructureLayer key={id} layerType={id} onStatus={handleInfrastructureStatus} pane="infrastructure" />
          ))}
          {/* A state or region: only what is in it. A state's points are asked for by state; the rest is cut to the
              outline, so it waits for that. */}
          {monitorOnly && !country && shownNational.map(({ id, scoped }) =>
            scoped && !isRegion(scope) ? (
              <InfrastructureLayer key={`${id}-${scope}`} layerType={id} uf={place} onStatus={handleInfrastructureStatus} pane="infrastructure" />
            ) : within ? (
              <InfrastructureLayer key={`${id}-${scope}`} layerType={id} within={within} onStatus={handleInfrastructureStatus} pane="infrastructure" />
            ) : null
          )}

          {!monitorOnly && (<>
          {/* Municipality Layer */}
          {showMunicipalityFill && displayData && (
            <>
              {visualizationMode === 'choropleth' || visualizationMode === 'clusters' ? (
                <MunicipalityLayer
                  data={displayData}
                  opacity={visualizationMode === 'clusters' ? 0.4 : mixPainted ? 0 : truckOn ? Math.min(opacity, 0.35) : opacity}
                  biomassType={biomassType}
                  selectedResidues={selectedResidues}
                  displayMetric={displayMetric}
                  colorMode={colorMode}
                  mapScenario={mapScenario}
                  daltonic={daltonic}
                  scaleBreaks={scaleBreaks}
                  showNationalBeta={showNationalBeta}
                  paintBetaData={isMgScope || showNationalBeta}
                  fillOverride={cropFill ?? (visualizationMode === 'choropleth' ? analysisFillFor : null)}
                  onMunicipalityClick={visualizationMode === 'clusters' ? undefined : handleMunicipalityClick}
                  onMunicipalityHover={visualizationMode === 'clusters' ? undefined : handleMunicipalityHover}
                />
              ) : (
                <>
                  <MunicipalityLayer
                    data={displayData}
                    opacity={mixPainted ? 0 : truckOn ? Math.min(opacity, 0.35) : opacity}
                    biomassType={biomassType}
                    selectedResidues={selectedResidues}
                    displayMetric={displayMetric}
                    colorMode={colorMode}
                    mapScenario={mapScenario}
                    daltonic={daltonic}
                    scaleBreaks={scaleBreaks}
                    showNationalBeta={showNationalBeta}
                    paintBetaData={isMgScope || showNationalBeta}
                    fillOverride={cropFill ?? contextFill}
                    onMunicipalityClick={handleMunicipalityClick}
                    onMunicipalityHover={handleMunicipalityHover}
                  />
                  {dotsView && <DotDensityLayer dots={dotsView.dots} />}
                  {symbolsView && <SectorSymbolLayer items={symbolsView.items} maxValue={symbolsView.maxValue} />}
                </>
              )}
            </>
          )}

          {/* C/N Choropleth overlay — hidden when cluster mode is active */}
          {/* Both beta choropleths follow the scope selector: the typology table
              they read covers SP+MG (1498 rows), so pinning them to SP left the
              MG scope painting nothing at all while the legend still announced
              the full SP+MG counts. */}
          {isCnMode && !fillHiddenByTool && !typologyLoading && activeStateData && (
            <CnChoroLayer geoJsonData={activeStateData} cnByIbge={cnByIbge} opacity={opacity} />
          )}

          {isTypologyMode && !fillHiddenByTool && !typologyLoading && activeStateData && (
            <TypologyChoroLayer
              geoJsonData={activeStateData}
              typologyMap={typologyMap}
              mode={colorMode === 'tipologia' ? 'tipologia' : 'regime'}
              highlightClass={highlightClass}
              opacity={opacity}
            />
          )}

          {/* Co-digestion Cluster Layer */}
          {visualizationMode === 'clusters' && clusterData?.clusters && (
            <CodigestionClusterLayer
              clusters={clusterData.clusters}
              selectedClusterId={selectedClusterId}
              onClusterClick={(cluster: CodigestionCluster) => {
                setSelectedClusterId(cluster.cluster_id);
                setShowClusterPanel(true);
              }}
            />
          )}

          {visibleLayerIds.includes('mapbiomas') && <MapBiomasLayer opacity={0.7} />}

          {/* National layers (PostGIS, migration 023). Each is small — the
              largest is 1,712 transmission lines — so they load at full
              resolution with no LOD, unlike the municipality choropleth. */}
          {NATIONAL_INFRA_LAYERS.map(({ id, scoped, uf, bbox }) =>
            visibleLayerIds.includes(id) ? (
              <InfrastructureLayer
                key={id}
                layerType={id}
                uf={scoped ? biogasUf : uf}
                bbox={bbox}
                onStatus={handleInfrastructureStatus}
                pane="infrastructure"
              />
            ) : null
          )}

          {/* São Paulo shapefile layers with no national equivalent loaded yet */}
          {visibleLayerIds.includes('railways') && <InfrastructureLayer layerType="railways" onStatus={handleInfrastructureStatus} pane="infrastructure" />}
          {visibleLayerIds.includes('etes') && <InfrastructureLayer layerType="etes" onStatus={handleInfrastructureStatus} pane="infrastructure" />}
          {visibleLayerIds.includes('intermediate-regions') && (
            intermediateRegionsGeoJSON
              ? <IntermediateRegionsMapLayer
                  geoJSON={intermediateRegionsGeoJSON}
                  opacity={opacity}
                />
              : <IntermediateRegionBoundaryLayer visible={true} />
          )}
          <MunicipalityHighlight feature={highlighted} fitKey={fitKey} />
          {isMounted && (
            <LandAroundLayer
              active={landOn}
              point={landOn && toolAccess === 'allowed' ? landPoint : null}
              radiusKm={landRadius}
              onPick={handleLandPick}
              openedFromLink={arrivalTool === 'land'}
            />
          )}
          {isMounted && gatherOn && (
            <GatherLayer
              active={gatherOn}
              point={toolAccess === 'allowed' ? gatherAt : null}
              radiusKm={gatherRadius}
              result={gatherUsed}
              outlined={desktop && measured}
              features={data?.features ?? []}
              onPick={handleGatherPick}
              openedFromLink={arrivalTool === 'gather'}
            />
          )}
          {isMounted && compareOn && filteredData && (
            <CompareLayer
              features={filteredData.features}
              allFeatures={data?.features ?? filteredData.features}
              pair={comparePair}
              interactive={toolAccess === 'allowed'}
              onPick={pickCompare}
              outlined={compareBrief}
              distanceKm={compareDistanceKm}
              distanceLabel={compareDistanceLabel}
              openedFromLink={arrivalTool === 'compare'}
            />
          )}
          {isMounted && similarOn && filteredData && (
            <SimilarLayer
              features={filteredData.features}
              allFeatures={data?.features ?? filteredData.features}
              result={toolAccess === 'allowed' ? similarResult : null}
              hovered={toolAccess === 'allowed' ? similarHovered : null}
              interactive={toolAccess === 'allowed'}
              onPick={pickSimilar}
              openedFromLink={arrivalTool === 'similar'}
            />
          )}
          {isMounted && truckOn && (
            <TruckReachLayer
              sites={truckSiteList}
              interactive={toolAccess === 'allowed'}
              selected={truckAllowed ? truckSite : null}
              openedWith={arrivalTool === 'truck' ? linkTools.truck.site : null}
              data={truckData}
              hovered={truckAllowed ? truckHovered : null}
              limit={truckLimit}
              showCircle={truckCircle && truckData !== null}
              features={data?.features ?? []}
              describe={describeTruckSite}
              onPick={pickTruckSite}
            />
          )}
          </>)}
        </MapContainer>
        </div>

        {/* Overlays — all absolute-positioned within the map area */}
        {/* Phones: under the top row. From md up the alerts ride inside the top
            row (below), so they sit under the controls however the row wraps. */}
        {infrastructureAlerts.length > 0 && (
          <div className="absolute top-28 right-4 z-[450] max-w-sm space-y-2 md:hidden">
            {infraAlertCards}
          </div>
        )}

        {isMounted && hoveredMunicipality && (
          <div className="hidden md:block">
            <EnhancedTooltip
              municipality={hoveredMunicipality}
              position={mousePosition}
              visible={true}
              metric={displayMetric}
              scenario={mapScenario}
            />
          </div>
        )}

        {/* The windows slide in from their edge and leave the same way
            (MapPresence keeps each one on screen for its exit). */}
        {/* Phones: the short card is a sheet, and its link opens the full
            profile in the sheet it always had. From md up both are in the
            result slot (above). */}
        {isMounted && !desktop && (
          <MapPresence show={placeView === 'card' && (monitorOnly ? brazilArea !== undefined : selectedMunicipality !== null)}>
            {placeCard(true)}
          </MapPresence>
        )}
        {/* Brazil on phones: the bbp panel in the same sheet chrome. */}
        {isMounted && !desktop && monitorOnly && (
          <MapPresence show={placeView === 'profile' && brazilArea !== undefined}>
            <aside
              aria-label={t('info.label')}
              className="surface-light absolute z-[1101] map-window flex flex-col overflow-y-auto border-t border-line bg-paper inset-x-0 bottom-[var(--map-bottom-bar,0px)] max-h-[55%]"
            >
              <div className="flex justify-center pt-2" aria-hidden="true">
                <span className="h-1 w-10 bg-ink/40" />
              </div>
              {brazilPanel({})}
            </aside>
          </MapPresence>
        )}
        {/* SP and MG on phones with a crop painted: the crop's panel in the
            same sheet chrome as Brasil's. */}
        {isMounted && !desktop && !monitorOnly && cropArea && (
          <MapPresence show={placeView === 'profile'}>
            <aside
              aria-label={t('info.label')}
              className="surface-light absolute z-[1101] map-window flex flex-col overflow-y-auto border-t border-line bg-paper inset-x-0 bottom-[var(--map-bottom-bar,0px)] max-h-[55%]"
            >
              <div className="flex justify-center pt-2" aria-hidden="true">
                <span className="h-1 w-10 bg-ink/40" />
              </div>
              {cropPanel({})}
            </aside>
          </MapPresence>
        )}
        {isMounted && !desktop && !monitorOnly && !cropArea && (
          <MapPresence show={placeView === 'profile' && selectedMunicipality !== null}>
            <MunicipalityProfilePanel
              municipality={selectedMunicipality}
              onClose={closePlace}
              visible={placeView === 'profile' && selectedMunicipality !== null}
              metric={displayMetric}
              scenario={mapScenario}
              features={data?.features}
            />
          </MapPresence>
        )}

        {isMounted && (
          <MapPresence show={landOn}>
          <LandAround
            point={landPoint}
            radius={landRadius}
            access={toolAccess}
            onRadiusChange={setLandRadius}
            onClose={closeTool}
          />
          </MapPresence>
        )}

        {isMounted && (
          <MapPresence show={crossOn}>
          <CrossWindow
            access={toolAccess}
            active={analysisShown ?? (toolAccess === 'allowed' ? null : analysisChosen)}
            onChoose={handleAnalysisChange}
            onClose={closeTool}
            result={analysisResult}
            loading={analysisWaiting && !analysisFailed}
            failed={analysisFailed}
            palette={daltonic ? 'cvd' : 'default'}
            stateLabel={placeName}
            picked={crossPicked}
            registry={registryViews}
            unavailable={analysisUnavailable}
            loginAnalysis={requestedRegistryRef}
          />
          </MapPresence>
        )}

        {isMounted && (
          <MapPresence show={gatherOn && !desktop}>
          <GatherWindow
            access={toolAccess}
            point={gatherAt}
            place={gatherPlace}
            radius={gatherRadius}
            onRadiusChange={setGatherRadius}
            result={gatherPlan}
            choices={plantChoices}
            scenarioLabel={scenarioLabel}
            onClose={closeTool}
          />
          </MapPresence>
        )}

        {isMounted && (
          <MapPresence show={similarOn}>
          <SimilarWindow
            access={toolAccess}
            of={similarOf}
            ofName={similarOfName}
            within={similarWithin}
            onWithinChange={changeSimilarWithin}
            dataState={similarDataState}
            result={toolAccess === 'allowed' ? similarResult : null}
            biomethaneOf={similarBiomethaneOf}
            scenarioLabel={t(isServedScenario(mapScenario) ? `scenario_${mapScenario}` : 'scenario_real')}
            onHover={setSimilarHovered}
            onOpen={openSimilar}
            onClose={closeTool}
          />
          </MapPresence>
        )}

        {isMounted && (
          <MapPresence show={truckOn}>
          <TruckReachWindow
            access={toolAccess}
            siteId={truckSite}
            site={truckPicked}
            state={truckState}
            summary={truckSummary}
            limit={truckLimit}
            onLimitChange={setTruckLimit}
            showCircle={truckCircle}
            onCircleChange={setTruckCircle}
            onPickSite={pickTruckSite}
            onHoverSite={setTruckHovered}
            onClose={closeTool}
          />
          </MapPresence>
        )}

        {isMounted && (
          <MapPresence show={compareOn && !compareBrief}>
          <Compare
            access={toolAccess}
            pair={comparePair}
            features={data?.features ?? []}
            scenario={mapScenario}
            siting={siting.data?.available ? siting.data.indicators : null}
            sitingState={figureState(siting)}
            landCover={compareLandCover.data}
            landCoverState={landCoverFigureState(compareLandCover)}
            distanceKm={compareDistanceKm}
            onRemove={pickCompare}
            onClose={closeTool}
          />
          </MapPresence>
        )}

        {isMounted && !monitorOnly && (
          <CodigestionDetailPanel
            cluster={showClusterPanel && selectedClusterId
              ? (clusterData?.clusters?.find(c => c.cluster_id === selectedClusterId) ?? null)
              : null}
            onClose={() => { setShowClusterPanel(false); setSelectedClusterId(null); }}
            visible={showClusterPanel && selectedClusterId !== null}
          />
        )}

        {isMounted && DATA_EXPORT_ENABLED && !monitorOnly && (
          <ExportControl data={displayData} visible={showExport} onClose={() => setShowExport(false)} />
        )}

        {!monitorOnly && visualizationMode === 'clusters' && clusterLoading && isMounted && (
          <div role="status" className="surface-light absolute bottom-24 left-1/2 z-[500] flex -translate-x-1/2 items-center gap-2 border border-line bg-paper px-3 py-2 text-xs text-ink shadow-md">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> {t('clusters_loading')}
          </div>
        )}

        {/* ── Bottom-left overlay stack ──
            One container per corner: overlays flow upward with a fixed gap,
            so legends can never overlap each other regardless of which
            combination is visible. pointer-events pass through the empty
            container; children remain interactive. Phones only: from md up the
            legends are in MapLegendDock. */}
        {!desktop && (
        <div className="absolute bottom-40 left-4 z-[500] flex flex-col-reverse items-start gap-2 pointer-events-none [&>*]:pointer-events-auto">

        {typologyLegend}
        {cnLegend}
        {isMounted && !desktop && <BiomassLayerLegend layerIds={keyedLayerIds} />}

        </div>
        )}{/* end bottom-left overlay stack */}

        {/* ── Bottom-right overlay stack (same non-overlapping flow), phones only.
            While the profile is open as a right-hand drawer (landscape) the
            stack moves left of it, so the legend stays readable next to the
            municipality it explains. ── */}
        {!desktop && (
        <div
          data-testid="map-bottom-right-stack"
          className={`absolute bottom-20 right-2 z-[500] flex flex-col-reverse items-end gap-2 pointer-events-none [&>*]:pointer-events-auto transition-[right] duration-200 ${
            selectedMunicipality && placeView === 'profile' ? 'landscape:right-[calc(min(88vw,360px)+1rem)]' : ''
          }`}
        >

        {/* Phones: the choropleth legend collapses to a chip (tap to expand) so it
            doesn't crowd the screen. From md up every legend is in MapLegendDock. */}
        {/* Brazil: the bbp key. */}
        {monitorOnly && (
          <>
            {!desktop && (
              <div data-tour="map-legend" className="md:hidden">
                {legendOpenMobile ? (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setLegendOpenMobile(false)}
                      aria-label={t('legend.collapse')}
                      className="absolute -top-2 -right-2 z-10 flex h-11 w-11 items-center justify-center rounded-lg border border-line-strong bg-paper"
                    >
                      <span className="block text-base leading-none text-ink-muted">×</span>
                    </button>
                    {brazilLegend}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLegendOpenMobile(true)}
                    className="surface-light flex min-h-11 items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-line-strong bg-paper text-xs font-semibold text-ink"
                  >
                    <span className="h-2.5 w-8" style={{ background: changed ? chipRamp : monitorRamp }} aria-hidden="true" />
                    {t('legend.title')}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {analysisLegend && <div data-tour="map-legend">{analysisLegend}</div>}
        {!monitorOnly && showMunicipalityFill && !analysisShown && visualizationMode !== 'clusters' && (
          visualizationMode === 'choropleth' ? (
            colorMode === 'biogas' ? (
              <>
                {/* Mobile — chip + expandable legend */}
                <div data-tour="map-legend" className="md:hidden">
                  {legendOpenMobile ? (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setLegendOpenMobile(false)}
                        aria-label={t('legend.collapse')}
                        className="absolute -top-2 -right-2 z-10 flex h-11 w-11 items-center justify-center rounded-lg border border-line-strong bg-paper"
                      >
                        <span className="block text-base leading-none text-gray-500">×</span>
                      </button>
                      {scaleLegend}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setLegendOpenMobile(true)}
                      className="surface-light flex min-h-11 items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-line-strong bg-paper text-xs font-semibold text-ink"
                    >
                      <span className="h-2.5 w-8" style={{ background: chipRamp }} aria-hidden="true" />
                      {t('legend.title')}
                    </button>
                  )}
                </div>
              </>
            ) : null
          ) : (
            magnitudeLegend
          )
        )}

        {isMounted && !desktop && <MapBiomasLegend visible={showMapBiomasLegend && !monitorOnly} />}

        </div>
        )}{/* end bottom-right overlay stack */}
      </div>

      {/* ── Mobile Tab Bar + Sheet (hidden on desktop, fixed position) ── */}
      {isMounted && (
        <MobileBottomSheet
          // Drawn anew after Back or Forward, so the ranking of a link opens with its sheet.
          key={trips}
          scopeUf={isMgScope ? 'MG' : 'SP'}
          // The reader's own choices: Mapa opens on them, whatever the ranking painted.
          selectedResidues={residuesPick}
          onResiduesChange={handleResiduesChange}
          biomassType={typePick}
          onBiomassTypeChange={handleBiomassTypeChange}
          visualizationMode={vizPick}
          onVisualizationModeChange={handleVisualizationModeChange}
          opacity={opacity}
          onOpacityChange={handleOpacityChange}
          layers={monitorOnly ? namedLayers.filter((l) => BRAZIL_LAYER_IDS.has(l.id)) : namedLayers}
          onLayerToggle={handleLayerToggle}
          municipalityCount={activeScopeCount}
          totalMunicipalities={activeScopeTotal}
          displayMetric={metricPick}
          onDisplayMetricChange={handleDisplayMetricChange}
          cnMatrix={cnMatrix}
          colorMode={colorMode}
          onColorModeChange={setColorMode}
          residueBreakdownAvailable={residueBreakdownAvailable}
          availableResidueCategories={availableResidueCategories}
          scenario={mapScenario}
          onScenarioChange={setMapScenario}
          daltonic={daltonic}
          onToggleDaltonic={toggleDaltonic}
          filters={monitorOnly && !desktop ? <BrazilControls view={bz} missingCrops={missingCrops} whole={country} monitorHref={barBinding.monitorHref} /> : undefined}
          picks={picks}
          municipalitiesOn={rankingOn}
          municipalities={desktop ? undefined : (close) => (
            <RankingPanel
              {...ranking}
              onPick={(code) => {
                close();
                ranking.onPick(code);
              }}
            />
          )}
          onOpenTab={(tab) => {
            if (tab === 'filters') setRankingOn(false);
            if (tab === 'municipalities') openPhoneRanking();
          }}
          onLeaveMunicipalities={leavePhoneRanking}
          initialSheet={!desktop && rankingOn ? 'municipalities' : undefined}
        />
      )}
    </div>
  );
}
