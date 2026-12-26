/**
 * Comprehensive tests for MapComponent
 * Tests loading states, filtering, layer management, and visualization modes
 */

import { flushSync } from 'react-dom';
import React from 'react';
import { render, screen, waitFor, act, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MapComponent from './MapComponent';
import { BRAZIL_LAYER_IDS } from '@/lib/mapLayers';
import type { MunicipalityCollection, MunicipalityFeature, MunicipalityProperties } from '@/types/geospatial';
import type { FilterCriteria } from '@/types/map';
import { municipalityProps } from '@/test/fixtures/municipality';
import { sourceCatalog } from '@/test/fixtures/sourceCatalog';
import type { SourceCatalog } from '@/lib/dataSources';

// next/dynamic's loader returns a Promise (import('./X')), so calling it and
// using the result as a component yields "Element type is invalid". The dynamic
// children are individually jest.mock'd below, so render a lightweight stub that
// resolves to the mocked module's default once the import settles.
jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: (loader: () => Promise<any>) => {
    const ReactLib = require('react');
    const Dynamic = (props: any) => {
      const [Comp, setComp] = ReactLib.useState(null);
      ReactLib.useEffect(() => {
        let active = true;
        Promise.resolve(loader())
          .then((mod: any) => { if (active) setComp(() => (mod && mod.default) || mod); })
          .catch(() => {});
        return () => { active = false; };
      }, []);
      return Comp ? ReactLib.createElement(Comp, props) : null;
    };
    return Dynamic;
  },
}));

// Resolve real pt-BR strings so text assertions (e.g. "Erro ao Carregar Mapa")
// match the shipped copy rather than raw keys.
jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

// Mock Leaflet CSS imports
jest.mock('leaflet/dist/leaflet.css', () => ({}));
jest.mock('@/lib/leafletConfig', () => ({}));

// Mock useGeospatialData hook.
// MapComponent also calls useCodigestionClusters, useResidueCNMatrix and
// useIntermediateRegionsGeoJSON — they must be stubbed too or the component
// throws "useCodigestionClusters is not a function" before render.
const mockUseGeospatialData = jest.fn();
const mockUseSitingIndicators = jest.fn((_enabled: boolean) => ({ data: undefined, isError: false }));
const mockUseLandCover = jest.fn((_enabled: boolean) => ({ data: undefined, isError: false }));
// Always answers, like a query that kept its data after a sign-out.
const mockUseTruckSites = jest.fn((_enabled: boolean) => ({ data: { available: true, built_at: '', sites: TRUCK_SITES }, isError: false }));
const mockUseTruckReach = jest.fn((_site: string | null, _enabled: boolean) => ({ data: undefined, isError: false, error: null }));
const TRUCK_SITES = [
  { site_id: 'ITB_SP_0005', name: 'Usina São Martinho', kind: 'ethanol', ibge_code: '3518206', municipality: 'Pradópolis', at_town_centre: false, lon: -48.07, lat: -21.36 },
  { site_id: 'ITB_SP_0006', name: 'Usina Alta Mogiana', kind: 'ethanol', ibge_code: '3549102', municipality: 'São Joaquim da Barra', at_town_centre: false, lon: -47.85, lat: -20.58 },
];
// Registry analyses (GET /analyses, /analyses/{id}); each test sets what the API answers.
type RegistryQuery = { data: unknown; isError: boolean; isSuccess: boolean };
const registryEmpty: RegistryQuery = { data: [], isError: false, isSuccess: true };
const mockUseRegistryAnalyses = jest.fn((_enabled: boolean): RegistryQuery => registryEmpty);
const mockUseRegistryAnalysis = jest.fn(
  (_id: string | null, _enabled: boolean): RegistryQuery => ({ data: undefined, isError: false, isSuccess: false }),
);
jest.mock('@/hooks/useGeospatialData', () => ({
  // The flag is kept: Brazil must turn the CP2B collection request off, not merely skip drawing it.
  useGeospatialData: (enabled?: boolean) => mockUseGeospatialData(enabled),
  useSummaryStatistics: () => ({ data: undefined }),
  useCodigestionClusters: () => ({ data: null, loading: false, error: null, isFetching: false, refetch: jest.fn() }),
  useResidueCNMatrix: () => ({ data: null, loading: false, error: null }),
  useIntermediateRegionsGeoJSON: () => ({ data: null, loading: false, error: null, isFetching: false, refetch: jest.fn() }),
  // Tooltip/panel top up from the per-municipality detail endpoint; the
  // collection is served slim (fields=map).
  useMunicipalityMetrics: () => ({ data: undefined, isLoading: false, error: null }),
  useSitingIndicators: (enabled: boolean) => mockUseSitingIndicators(enabled),
  useMunicipalityLandCover: (_year: number, enabled: boolean) => mockUseLandCover(enabled),
  useTruckSites: (enabled: boolean) => mockUseTruckSites(enabled),
  useTruckReach: (site: string | null, enabled: boolean) => mockUseTruckReach(site, enabled),
  useRegistryAnalyses: (enabled: boolean) => mockUseRegistryAnalyses(enabled),
  useRegistryAnalysis: (id: string | null, enabled: boolean) => mockUseRegistryAnalysis(id, enabled),
}));

// MAP_ANALYSES_ENABLED is a build-time constant; a getter lets each test pick it.
let mockAnalysesEnabled = false;
jest.mock('@/lib/featureFlags', () => ({
  ...jest.requireActual('@/lib/featureFlags'),
  get MAP_ANALYSES_ENABLED() { return mockAnalysesEnabled; },
}));

// The Biomass Monitor's switch is read from the environment at build time; a
// getter lets each test pick it. Off, /map is SP and MG only, as in production.
let mockMonitorEnabled = false;
// jsdom has no matchMedia, so the map renders its phone layout; a test can ask for md and up.
let mockDesktop = false;
// The docked panel is a stand-in, except where a test checks its real wiring.
let mockRealPanel = false;
jest.mock('./useMinWidth', () => ({ useMinWidth: () => mockDesktop }));
jest.mock('@/features/monitor/flags', () => ({
  ...jest.requireActual('@/features/monitor/flags'),
  get MONITOR_ENABLED() { return mockMonitorEnabled; },
}));

// The Monitor API (Brazil scope), answered from the captured synthetic samples.
// Every geometry is the 27 states', so a click on 'MT' finds its unit at any level.
const mockUseReleases = jest.fn();
// The feedstock route (PR #84): herds, aquaculture, SNIS, outside bbp. Santos has 1,200 head, São Paulo a
// served zero, and a code outside SP (Alta Floresta d'Oeste) the largest herd.
const mockUseFeedstockMap = jest.fn();
const mockUsePlaceCrops = jest.fn();
let mockCropYears = false;
let mockPlaceLoading = false;
/** Maps still on their way, or failed: a crop, a crop and its quantity or source ("corn/pam"), or a feedstock. */
let mockPending: string[] = [];
let mockFailed: string[] = [];
/** The colouring each render gave the map: SP and MG's override (null is the potential), the other places' fill. */
const mockPaints: unknown[] = [];
jest.mock('@/features/monitor/api/queries', () => {
  const answer = (data: unknown) => ({ data, isLoading: false, error: null, refetch: jest.fn() });
  const releases = jest.requireActual('@/features/monitor/__fixtures__/releases.json');
  const crops = jest.requireActual('@/features/monitor/__fixtures__/crops.json');
  const uf = jest.requireActual('@/features/monitor/__fixtures__/geometry_level_uf.json');
  const map = jest.requireActual('@/features/monitor/__fixtures__/map_crop_soybean_level_uf_metric_area_source_mapbiomas_year_2024.json');
  // The 27 states, and Londrina for what is seen by municipality.
  const londrina = { level: 'municipality', code: '4113700', name: 'Londrina', uf: 'PR', cd_uf: '41', rgint: '4104' };
  const outlines = { ...uf, features: [...uf.features, { ...uf.features[0], properties: londrina }] };
  const municipalities = {
    areas: [
      ['4113700', 'Londrina'], ['3548500', 'Santos'], ['3543402', 'Ribeirão Preto'], ['3106200', 'Belo Horizonte'], ['2927408', 'Salvador'],
    ].map(([code, name]) => ({ code, name })),
  };
  const everywhere = { crops: crops.crops.map((c: { code: string }) => ({ code: c.code, years: [1974, 2024], area_ha: 1 })) };
  const inParana = {
    crops: everywhere.crops.map((c: { code: string }) => (c.code === 'cotton' ? { ...c, years: null, area_ha: null } : c)),
  };
  const cropYears = { series: ['pam', 'mapbiomas'].map((source) => ({ source, points: [2022, 2023, 2024].map((year) => ({ year, value: year })) })) };
  // The answer names what was asked for, the same object for the same question.
  const maps = new Map<string, unknown>();
  const mapFor = (request: object) => {
    const key = JSON.stringify(request);
    if (!maps.has(key)) maps.set(key, { ...map, ...request, ...((request as { source?: string }).source === 'ratio' ? { unit: '1', breaks: [0.5, 0.8, 1.25, 2] } : {}) });
    return maps.get(key);
  };
  const served = (names: string[], data: () => unknown) =>
    names.some((n) => mockFailed.includes(n)) ? { ...answer(undefined), error: new Error('down') }
      : names.some((n) => mockPending.includes(n)) ? { ...answer(undefined), isLoading: true }
        : answer(data());
  return {
    useReleases: (enabled: boolean) => {
      mockUseReleases(enabled);
      return answer(enabled ? releases : undefined);
    },
    useCrops: (release: number | null) => answer(release === null ? undefined : crops),
    useGeometry: (release: number | null) => answer(release === null ? undefined : outlines),
    useAreas: (release: number | null, level: string) =>
      answer(release === null ? undefined : level === 'municipality' ? municipalities : { areas: [] }),
    // Paraná has no cotton; every other place has every crop.
    usePlaceCrops: (release: number | null, place: string | undefined) => {
      mockUsePlaceCrops(release, place);
      return answer(release === null || place === undefined || mockPlaceLoading ? undefined : place === 'PR' ? inParana : everywhere);
    },
    useMapValues: (release: number | null, request: unknown) => {
      if (release === null || !request) return answer(undefined);
      const { crop, metric, source } = request as { crop: string; metric: string; source: string };
      return served([crop, `${crop}/${metric}`, `${crop}/${source}`], () => mapFor(request as object));
    },
    // A crop's years are still loading, except where a test plays them.
    useTimeseries: () => mockCropYears ? answer(cropYears) : ({ data: undefined, isLoading: true, error: null, refetch: jest.fn() }),
    useMunicipalityPoints: () => answer(undefined),
    useFeedstockSeries: (request: { variable: string } | null) =>
      answer(request === null ? undefined : { points: [2022, 2023, 2024].map((year) => ({ year, value: year, with_value: 2, preliminary: false })) }),
    useEmptyFeedstocks: () => new Set<string>(),
    useFeedstockMap: (request: { variable: string; year?: number | null } | null) => {
      mockUseFeedstockMap(request);
      if (request === null) return answer(undefined);
      return served([request.variable], () => mapFor({
              variable: request.variable,
              source: 'ibge_ppm',
              source_label: 'IBGE PPM',
              year: request.year ?? 2024,
              years: [2022, 2023, 2024],
              level: 'municipality',
              unit: 'head',
              rule: 'as_reported',
              spatial_unit: 'municipality',
              preliminary: false,
              values: { '3548500': 1200, '3550308': 0, '1100015': 585500 },
              counts: { with_value: 2, total: 3 },
              breaks: [100, 1000, 10000, 100000],
              classing: 'quantile',
              breaks_source: 'api_interim',
      }));
    },
  };
});

// The bbp layer: the unit it outlines, the space the windows take, and a stand-in for a click on Mato Grosso.
jest.mock('@/features/monitor/components/BbpBiomassLayer', () => ({
  __esModule: true,
  BBP_LAYER_CLASS: 'bbp-layer-class',
  default: ({ selected, insets, opacity, onSelect, fillFor }: any) => (mockPaints.push(fillFor ?? null),
    <div data-testid="bbp-layer" data-selected={selected ?? ''} data-opacity={opacity} data-insets={`${insets.left},${insets.right}`}>
      <button type="button" onClick={() => onSelect('MT')}>bbp click</button>
    </div>
  ),
}));

// Camadas' counts are requests of their own; the switches do not wait for them.
jest.mock('@/hooks/useLayerCounts', () => ({ useLayerCounts: () => ({ counts: {}, missing: new Set() }) }));

// The source registry; null, as while it loads, unless a test sets it.
let mockCatalog: SourceCatalog | null = null;
jest.mock('@/hooks/useDataSources', () => ({ ...jest.requireActual('@/hooks/useDataSources'), useDataSources: () => mockCatalog }));

// The beta typology hook lives in a separate module and also calls React
// Query — stub it so the component doesn't need a QueryClientProvider.
jest.mock('@/hooks/useTypologyProfiles', () => ({
  useTypologyProfiles: () => ({ typology: [], typologyMap: {}, isLoading: false, error: null }),
}));

// Mock child components to simplify testing
jest.mock('react-leaflet', () => ({
  MapContainer: ({ children }: any) => <div data-testid="map-container">{children}</div>,
  TileLayer: () => <div data-testid="tile-layer" />,
  ScaleControl: () => <div data-testid="scale-control" />,
  ZoomControl: () => <div data-testid="zoom-control" />,
  // ScopeViewController calls flyTo/setView; InfraPane calls getPane/createPane.
  useMap: () => ({
    flyTo: jest.fn(),
    setView: jest.fn(),
    getPane: jest.fn(() => undefined),
    createPane: jest.fn(() => ({ style: {} })),
  }),
}));

// The outline of the selected municipality: which one, and whether the view was asked to frame it.
jest.mock('./MunicipalityHighlight', () => ({
  __esModule: true,
  default: ({ feature, fitKey }: any) =>
    feature ? (
      <div data-testid="municipality-highlight" data-ibge={feature.properties.ibge_code} data-fit={fitKey} />
    ) : null,
}));

// Who may use the click tools; each test sets it.
let mockToolAccess: 'allowed' | 'sign_in' | 'pending' | 'loading' = 'allowed';
jest.mock('@/lib/mapToolAccess', () => ({
  useMapToolAccess: () => mockToolAccess,
}));

// The Land around window renders for real; its sign-in link is a plain anchor.
jest.mock('@/navigation', () => ({
  Link: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

// The analysis behind the Land around window.
const mockAnalyzeProximity = jest.fn();
jest.mock('@/services/proximityApi', () => ({
  ...jest.requireActual('@/services/proximityApi'),
  analyzeProximity: (...args: unknown[]) => mockAnalyzeProximity(...args),
}));

// Compare on the map: the pair it draws, and a stand-in for a click on Ribeirão Preto.
jest.mock('./CompareLayer', () => ({
  __esModule: true,
  default: ({ pair, interactive, outlined, onPick }: any) => (
    <div data-testid="compare-layer" data-outlined={String(Boolean(outlined))} data-pair={pair.join(',')} data-interactive={String(interactive)}>
      <button type="button" onClick={() => onPick('3543402')}>compare click</button>
    </div>
  ),
}));

// Gather on the map: where the plant is, and a stand-in for a map click.
jest.mock('./GatherLayer', () => ({
  __esModule: true,
  default: ({ point, radiusKm, outlined, onPick }: any) => (
    <div data-testid="gather-layer" data-outlined={String(Boolean(outlined))} data-point={point ? `${point.lat},${point.lng}` : ''} data-radius={radiusKm}>
      <button type="button" onClick={() => onPick({ lat: -22.9, lng: -47.06 })}>gather click</button>
    </div>
  ),
}));

// Find similar on the map: the picked municipality, and a stand-in for a click on Ribeirão Preto.
jest.mock('./SimilarLayer', () => ({
  __esModule: true,
  default: ({ result, interactive, onPick }: any) => (
    <div data-testid="similar-layer" data-result={result?.status ?? ''} data-interactive={String(interactive)}>
      <button type="button" onClick={() => onPick('3543402')}>similar click</button>
    </div>
  ),
}));

// Truck reach on the map: the sites it draws, the pick, and a stand-in for a click on Alta Mogiana.
jest.mock('./TruckReachLayer', () => ({
  __esModule: true,
  default: ({ sites, selected, interactive, onPick }: any) => (
    <div data-testid="truck-layer" data-sites={sites.length} data-selected={selected ?? ''} data-interactive={String(interactive)}>
      <button type="button" onClick={() => onPick('ITB_SP_0006')}>truck click</button>
    </div>
  ),
}));

// The circle on the map: which point it draws, and a stand-in for a map click.
jest.mock('./LandAroundLayer', () => ({
  __esModule: true,
  default: ({ active, point, radiusKm, onPick }: any) => (
    <div
      data-testid="land-around-layer"
      data-active={String(active)}
      data-point={point ? `${point.lat},${point.lng}` : ''}
      data-radius={radiusKm}
    >
      <button type="button" onClick={() => onPick({ lat: -21.18, lng: -47.81 })}>map click</button>
    </div>
  ),
}));

jest.mock('./MunicipalityLayer', () => ({
  __esModule: true,
  default: ({ data, biomassType, opacity, paintBetaData, onMunicipalityClick, fillOverride }: any) => (mockPaints.push(fillOverride ?? null),
    <div
      data-testid="municipality-layer"
      data-biomass-type={biomassType}
      data-opacity={opacity}
      data-paint-beta={String(Boolean(paintBetaData))}
    >
      {data?.features?.length || 0} municipalities
      {onMunicipalityClick && data?.features?.[0] && (
        <button type="button" onClick={() => onMunicipalityClick(data.features[0])}>municipality click</button>
      )}
    </div>
  ),
}));

jest.mock('./DotDensityLayer', () => ({
  __esModule: true,
  default: ({ dots }: any) => <div data-testid="dot-layer" data-dots={dots.length} />,
  dotRadius: () => 1,
}));

jest.mock('./SectorSymbolLayer', () => ({
  __esModule: true,
  default: ({ items }: any) => <div data-testid="symbol-layer" data-items={items.length} />,
}));

jest.mock('./InfrastructureLayer', () => ({
  __esModule: true,
  // A click stands in for an answer with nothing in it.
  default: ({ layerType, uf, within, onStatus }: any) => (
    <div onClick={() => onStatus?.({ layerType, state: 'empty', count: 0 })} data-testid={`infrastructure-layer-${layerType}`} data-uf={uf ?? ''} data-within={within ? within.ufs.join() : ''}>{layerType}</div>
  ),
}));

jest.mock('./MapBiomasLayer', () => ({
  __esModule: true,
  default: ({ opacity }: any) => (
    <div data-testid="mapbiomas-layer" data-opacity={opacity} />
  ),
}));

// The docked panel's shell is replaced by one page with every tab in it, so a test needs no tab
// clicks; its Monitor and Análises are the real ones. The panel is drawn from md up only.
jest.mock('./DesktopLeftPanel', () => ({
  __esModule: true,
  default: (props: any) => {
    const { place, tab, onTabChange, folded, onFoldedChange, potential, monitor, ranking, project, layers, analyses, sources, guide } = props;
    if (mockRealPanel) {
      const RealPanel = jest.requireActual('./DesktopLeftPanel').default;
      return <RealPanel {...props} />;
    }
    const MonitorPanel = jest.requireActual('./MonitorPanel').default;
    const AnalysesPanel = jest.requireActual('./AnalysesPanel').default;
    const RankingPanel = jest.requireActual('./RankingPanel').default;
    const ProjectPanel = jest.requireActual('./ProjectPanel').default;
    return (
      <div
        data-testid="desktop-left-panel"
        role="complementary"
        aria-label={`Biomassa · ${place}`}
        data-tab={tab}
        data-active-analysis={analyses.activeQuestion ?? ''}
        data-monitor-source={JSON.stringify(sources.monitorOn)}
        data-painting={potential.painting?.what}
      >
        <button onClick={() => onFoldedChange(!folded)}>{folded ? 'unfold panel' : 'fold panel'}</button>
        {['potential', 'monitor', 'municipalities', 'project', 'layers', 'analyses', 'sources'].map((name) => (
          <button key={name} onClick={() => onTabChange(name)}>{`tab ${name}`}</button>
        ))}
        <div data-testid="panel-monitor">{monitor && <MonitorPanel {...monitor} />}</div>
        <div data-testid="panel-ranking">{tab === 'municipalities' && <RankingPanel {...ranking} />}</div>
        <div data-testid="panel-project">{tab === 'project' && <ProjectPanel {...project} />}</div>
        <div data-testid="panel-analyses"><AnalysesPanel {...analyses} /></div>
        <div data-testid="panel-guide">{guide}</div>
        <div data-testid="municipality-count">{potential.total?.counted} / {potential.totalMunicipalities}</div>
        <select
          data-testid="visualization-mode-select"
          value={potential.visualizationMode}
          onChange={(e) => potential.onVisualizationModeChange(e.target.value)}
        >
          <option value="choropleth">Choropleth</option>
          <option value="dots">Dots</option>
          <option value="symbols">Symbols</option>
        </select>
        <button onClick={() => layers.onBasemapChange('satelite')}>basemap: {layers.basemap}</button>
        {layers.layers.map((layer: any) => (
          <button
            key={layer.id}
            data-testid={`layer-toggle-${layer.id}`}
            disabled={layer.disabledReason !== undefined}
            onClick={() => layers.onLayerToggle(layer.id, !layer.visible)}
          >
            {layer.name}: {layer.visible ? 'ON' : 'OFF'}
          </button>
        ))}
      </div>
    );
  },
}));

jest.mock('./MapLegend', () => ({
  __esModule: true,
  default: ({ displayMetric, empty }: any) => <div data-testid="map-legend" data-metric={displayMetric} data-empty={String(Boolean(empty))}>Legend</div>,
}));

jest.mock('./MagnitudeLegend', () => ({
  __esModule: true,
  default: ({ view, facts }: any) => <div data-testid="magnitude-legend" data-view={view} data-count={facts.count} />,
}));

jest.mock('./MapBiomasLegend', () => ({
  __esModule: true,
  default: ({ visible }: any) => visible ? <div data-testid="mapbiomas-legend">MapBiomas Legend</div> : null,
}));

jest.mock('./BiomassLayerLegend', () => ({
  __esModule: true,
  // Mirrors the real contract: the legend is a function of which plant layers
  // are on, and names them, so a test can assert WHICH types are explained.
  default: ({ layerIds = [] }: any) =>
    layerIds.length > 0 ? (
      <div data-testid="biomass-layer-legend">{layerIds.join(',')}</div>
    ) : null,
}));

jest.mock('./MapLoadingSkeleton', () => ({
  __esModule: true,
  default: () => <div data-testid="loading-skeleton">Loading...</div>,
}));

// Sample test data
const createMunicipalityFeature = (overrides: Partial<MunicipalityProperties> = {}): MunicipalityFeature => ({
  type: 'Feature',
  geometry: {
    type: 'Polygon',
    coordinates: [[[-46.0, -23.0], [-46.1, -23.0], [-46.1, -23.1], [-46.0, -23.1], [-46.0, -23.0]]],
  },
  properties: municipalityProps({
    ibge_code: '3550308',
    name: 'São Paulo',
    intermediate_region: 'São Paulo',
    total_biomass_tons_year: 1_000,
    total_biogas_m3_year: 100_000_000,
    agricultural_biogas_m3_year: 30_000_000,
    livestock_biogas_m3_year: 40_000_000,
    urban_biogas_m3_year: 30_000_000,
    sugarcane_biogas_m3_year: 20_000_000,
    soybean_biogas_m3_year: 5_000_000,
    corn_biogas_m3_year: 3_000_000,
    coffee_biogas_m3_year: 2_000_000,
    citrus_biogas_m3_year: 0,
    cattle_biogas_m3_year: 25_000_000,
    swine_biogas_m3_year: 10_000_000,
    poultry_biogas_m3_year: 5_000_000,
    aquaculture_biogas_m3_year: 0,
    rsu_biogas_m3_year: 20_000_000,
    rpo_biogas_m3_year: 10_000_000,
    ...overrides,
  }),
});

/** Filters as the map page starts them, with the criteria a test sets on top. */
const filters = (criteria: Partial<FilterCriteria>): FilterCriteria => ({
  residueTypes: [],
  regions: [],
  searchQuery: '',
  nearRailway: false,
  nearPipeline: false,
  nearSubstation: false,
  proximityRadius: 50,
  ...criteria,
});

const createMunicipalityCollection = (features: MunicipalityFeature[]): MunicipalityCollection => ({
  type: 'FeatureCollection',
  features,
});

/** Another place, chosen as the reader does: the header's menu from md up, the sheet on phones. */
const goTo = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: /^Escolher o lugar no mapa/ }));
  const option = { name: new RegExp(`^([A-Z]{2}, )?${name}`) };
  if (mockDesktop) {
    fireEvent.click(screen.getAllByRole('option', option)[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Ver no mapa' }));
    return;
  }
  const sheet = within(screen.getByRole('dialog', { name: 'Lugar do mapa' }));
  fireEvent.click(sheet.getByRole('tab', { name: name === 'Brasil' ? 'Região' : 'Estado' }));
  fireEvent.click(sheet.getAllByRole('option', option)[0]);
  fireEvent.click(sheet.getByRole('button', { name: 'Fechar' }));
};
const linkParams = () => new URLSearchParams(window.location.search);

describe('MapComponent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    // MapComponent syncs filter/visualization state into the URL via
    // history.replaceState. jsdom's window.location persists across tests
    // within this file, so a previous test's URL params would otherwise leak
    // into the next test's initial state (read via readURLParam on mount).
    window.history.replaceState(null, '', '/');
    mockAnalysesEnabled = false;
    mockMonitorEnabled = false;
    mockDesktop = false;
    mockRealPanel = false;
    mockCatalog = null;
    mockToolAccess = 'allowed';
    mockUseRegistryAnalyses.mockImplementation(() => registryEmpty);
    mockUseRegistryAnalysis.mockImplementation(() => ({ data: undefined, isError: false, isSuccess: false }));
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  describe('Loading State', () => {
    it('should display loading skeleton when loading', () => {
      mockUseGeospatialData.mockReturnValue({
        data: null,
        loading: true,
        error: null,
      });

      render(<MapComponent />);

      expect(screen.getByTestId('loading-skeleton')).toBeInTheDocument();
      expect(screen.getByText('Loading...')).toBeInTheDocument();
    });

    it('should show the map as soon as the data is there', () => {
      const sampleData = createMunicipalityCollection([
        createMunicipalityFeature(),
      ]);

      mockUseGeospatialData.mockReturnValue({
        data: sampleData,
        loading: false,
        error: null,
      });

      render(<MapComponent />);

      // No fixed wait after the data arrives: the loader used to hold the
      // map back for 1.5 s, and again on every background refetch.
      expect(screen.queryByTestId('loading-skeleton')).not.toBeInTheDocument();
    });
  });

  describe('Error State', () => {
    it('should display error message when fetch fails', () => {
      mockUseGeospatialData.mockReturnValue({
        data: null,
        loading: false,
        error: new Error('Backend API não está respondendo'),
      });

      render(<MapComponent />);

      expect(screen.getByText('Erro ao Carregar Mapa')).toBeInTheDocument();
      expect(screen.getByText('Backend API não está respondendo')).toBeInTheDocument();
    });

    it('should display the raw error message', () => {
      mockUseGeospatialData.mockReturnValue({
        data: null,
        loading: false,
        error: new Error('Network error'),
      });

      render(<MapComponent />);

      expect(screen.getByText('Network error')).toBeInTheDocument();
    });

    it('should show reload button on error', () => {
      mockUseGeospatialData.mockReturnValue({
        data: null,
        loading: false,
        error: new Error('Network error'),
      });

      render(<MapComponent />);

      const reloadButton = screen.getByRole('button', { name: /Recarregar Página/i });
      expect(reloadButton).toBeInTheDocument();
    });
  });

  describe('No Data State', () => {
    it('should display "no data" message when features are empty', () => {
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([]),
        loading: false,
        error: null,
      });

      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(screen.getByText('Nenhum Dado Disponível')).toBeInTheDocument();
    });

    it('should show "try again" button when no data', () => {
      mockUseGeospatialData.mockReturnValue({
        data: null,
        loading: false,
        error: null,
      });

      render(<MapComponent />);

      const tryAgainButton = screen.getByRole('button', { name: /Tentar Novamente/i });
      expect(tryAgainButton).toBeInTheDocument();
    });
  });

  describe('Successful Rendering', () => {
    beforeEach(() => { mockDesktop = true; }); // the docked panel is drawn from md up

    const sampleMunicipalities = createMunicipalityCollection([
      createMunicipalityFeature({ name: 'São Paulo', ibge_code: '3550308' }),
      createMunicipalityFeature({ name: 'Campinas', ibge_code: '3509502' }),
      createMunicipalityFeature({ name: 'Santos', ibge_code: '3548500' }),
    ]);

    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({
        data: sampleMunicipalities,
        loading: false,
        error: null,
      });
    });

    it('should render map container with correct data', async () => {
      render(<MapComponent />);

      // Fast-forward rendering timer
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('map-container')).toBeInTheDocument();
        // OpenStreetMap alone: it prints its own names, so no overlay doubles them.
        expect(screen.getAllByTestId('tile-layer')).toHaveLength(1);
      });
    });

    it('should render municipality layer by default', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-layer')).toBeInTheDocument();
        expect(screen.getByText('3 municipalities')).toBeInTheDocument();
      });
    });

    it('should render all panel components', async () => {
      mockDesktop = true; // the legend is in the docked panel; phones have a chip
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('desktop-left-panel')).toBeInTheDocument();
        expect(screen.getByTestId('map-legend')).toBeInTheDocument();
      });
    });

    it('should pass correct props to municipality layer', async () => {
      render(<MapComponent biomassType="agricultural" opacity={0.5} />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        const layer = screen.getByTestId('municipality-layer');
        expect(layer).toHaveAttribute('data-biomass-type', 'agricultural');
        expect(layer).toHaveAttribute('data-opacity', '0.5');
      });
    });
  });

  describe('Visualization Mode Switching', () => {
    beforeEach(() => { mockDesktop = true; }); // the docked panel is drawn from md up

    const sampleData = createMunicipalityCollection([
      createMunicipalityFeature(),
    ]);

    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({
        data: sampleData,
        loading: false,
        error: null,
      });
    });

    it('should render choropleth by default', async () => {
      mockDesktop = true; // the legend is in the docked panel; phones have a chip
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-layer')).toBeInTheDocument();
        expect(screen.getByTestId('map-legend')).toBeInTheDocument();
        expect(screen.queryByTestId('dot-layer')).not.toBeInTheDocument();
      });
    });

    it('switches to Pontos: the dots over the municipalities as context, with their key', async () => {
      const user = userEvent.setup({ delay: null });
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('visualization-mode-select')).toBeInTheDocument();
      });

      await user.selectOptions(screen.getByTestId('visualization-mode-select'), 'dots');

      await waitFor(() => {
        expect(screen.getByTestId('dot-layer')).toBeInTheDocument();
        expect(screen.getByTestId('magnitude-legend')).toHaveAttribute('data-view', 'dots');
        // The outlines stay, for hover and click.
        expect(screen.getByTestId('municipality-layer')).toBeInTheDocument();
        expect(screen.queryByTestId('map-legend')).not.toBeInTheDocument();
      });
      expect(window.location.search).toContain('mode=dots');

      await user.selectOptions(screen.getByTestId('visualization-mode-select'), 'symbols');
      await waitFor(() => {
        expect(screen.getByTestId('symbol-layer')).toBeInTheDocument();
        expect(screen.queryByTestId('dot-layer')).not.toBeInTheDocument();
        expect(screen.getByTestId('magnitude-legend')).toHaveAttribute('data-view', 'symbols');
      });
    });

    it('opens an old heat or bubble link in the view that replaced it', async () => {
      window.history.replaceState(null, '', '/map?mode=bubble');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(await screen.findByTestId('symbol-layer')).toBeInTheDocument();
    });
  });

  describe('Layer Management', () => {
    beforeEach(() => { mockDesktop = true; }); // the docked panel is drawn from md up

    const sampleData = createMunicipalityCollection([
      createMunicipalityFeature(),
    ]);

    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({
        data: sampleData,
        loading: false,
        error: null,
      });
    });

    it('should toggle MapBiomas layer', async () => {
      const user = userEvent.setup({ delay: null });
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.queryByTestId('mapbiomas-layer')).not.toBeInTheDocument();
      });

      const mapbiomasToggle = await waitFor(() => screen.getByTestId('layer-toggle-mapbiomas'));
      await user.click(mapbiomasToggle);

      await waitFor(() => {
        expect(screen.getByTestId('mapbiomas-layer')).toBeInTheDocument();
        expect(screen.getByTestId('mapbiomas-legend')).toBeInTheDocument();
      });
    });

    it('should toggle biogas-plants layer and legend', async () => {
      const user = userEvent.setup({ delay: null });
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.queryByTestId('infrastructure-layer-biogas_plant')).not.toBeInTheDocument();
      });

      const biogasToggle = await waitFor(() => screen.getByTestId('layer-toggle-biogas_plant'));
      await user.click(biogasToggle);

      await waitFor(() => {
        expect(screen.getByTestId('infrastructure-layer-biogas_plant')).toBeInTheDocument();
        expect(screen.getByTestId('biomass-layer-legend')).toHaveTextContent('biogas_plant');
      });
    });

    // The legend was wired to a single `if (layerId === 'biogas_plant')`, so
    // these three drew markers with nothing on screen to decode them.
    it.each([
      'ethanol_plant',
      'biomass_thermal_plant',
      'biodiesel_plant',
    ])('should render the plants legend for %s', async (layerId) => {
      const user = userEvent.setup({ delay: null });
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(screen.queryByTestId('biomass-layer-legend')).not.toBeInTheDocument();

      const toggle = await waitFor(() => screen.getByTestId(`layer-toggle-${layerId}`));
      await user.click(toggle);

      await waitFor(() => {
        expect(screen.getByTestId(`infrastructure-layer-${layerId}`)).toBeInTheDocument();
        expect(screen.getByTestId('biomass-layer-legend')).toHaveTextContent(layerId);
      });
    });

    // ...and the legend must describe only what is on: turning a plant layer
    // off has to take its entry away, not leave a fixed list of four.
    it('should drop a plant type from the legend when its layer is switched off', async () => {
      const user = userEvent.setup({ delay: null });
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      const ethanolToggle = await waitFor(() => screen.getByTestId('layer-toggle-ethanol_plant'));
      await user.click(ethanolToggle);
      await waitFor(() => {
        expect(screen.getByTestId('biomass-layer-legend')).toHaveTextContent('ethanol_plant');
      });

      await user.click(ethanolToggle);
      await waitFor(() => {
        expect(screen.queryByTestId('biomass-layer-legend')).not.toBeInTheDocument();
      });
    });

    it('should toggle infrastructure layers', async () => {
      const user = userEvent.setup({ delay: null });
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      const pipelinesToggle = await waitFor(() => screen.getByTestId('layer-toggle-gas_pipeline_transport'));
      await user.click(pipelinesToggle);

      await waitFor(() => {
        expect(screen.getByTestId('infrastructure-layer-gas_pipeline_transport')).toBeInTheDocument();
      });

      const substationsToggle = await waitFor(() => screen.getByTestId('layer-toggle-substation'));
      await user.click(substationsToggle);

      await waitFor(() => {
        expect(screen.getByTestId('infrastructure-layer-substation')).toBeInTheDocument();
      });
    });

    it('should show/hide MapBiomas legend with layer toggle', async () => {
      const user = userEvent.setup({ delay: null });
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      // Initially no legend
      await waitFor(() => {
        expect(screen.queryByTestId('mapbiomas-legend')).not.toBeInTheDocument();
      });

      // Turn on MapBiomas layer
      const mapbiomasToggle = await waitFor(() => screen.getByTestId('layer-toggle-mapbiomas'));
      await user.click(mapbiomasToggle);

      await waitFor(() => {
        expect(screen.getByTestId('mapbiomas-legend')).toBeInTheDocument();
      });

      // Turn off MapBiomas layer
      await user.click(mapbiomasToggle);

      await waitFor(() => {
        expect(screen.queryByTestId('mapbiomas-legend')).not.toBeInTheDocument();
      });
    });
  });

  describe('Filtering Functionality', () => {
    beforeEach(() => { mockDesktop = true; }); // the docked panel is drawn from md up

    const createFilteredData = () => createMunicipalityCollection([
      createMunicipalityFeature({
        name: 'São Paulo',
        ibge_code: '3550308',
        total_biogas_m3_year: 100_000_000,
        agricultural_biogas_m3_year: 30_000_000,
        sugarcane_biogas_m3_year: 20_000_000,
        intermediate_region: 'São Paulo',
      }),
      createMunicipalityFeature({
        name: 'Campinas',
        ibge_code: '3509502',
        total_biogas_m3_year: 50_000_000,
        agricultural_biogas_m3_year: 40_000_000,
        sugarcane_biogas_m3_year: 0,
        intermediate_region: 'Campinas',
      }),
      createMunicipalityFeature({
        name: 'Santos',
        ibge_code: '3548500',
        total_biogas_m3_year: 30_000_000,
        agricultural_biogas_m3_year: 5_000_000,
        sugarcane_biogas_m3_year: 0,
        intermediate_region: 'Santos',
      }),
    ]);

    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({
        data: createFilteredData(),
        loading: false,
        error: null,
      });
    });

    // The search selects; it never filters. A municipality named on load (by
    // name or IBGE code) is outlined and framed, its neighbours stay on the map,
    // and the URL keeps it as ?m=<ibge>.
    it.each([
      ['its name', 'campinas'],
      ['its IBGE code', '3509502'],
    ])('selects a municipality named by %s, keeping every other one on the map', async (_label, query) => {
      render(<MapComponent searchQuery={query} />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-highlight')).toHaveAttribute('data-ibge', '3509502');
      });
      expect(screen.getByTestId('municipality-highlight')).toHaveAttribute('data-fit', '1');
      expect(screen.getByTestId('municipality-layer')).toHaveTextContent('3 municipalities');
      expect(window.location.search).toContain('m=3509502');
    });

    it('selects the municipality an ?m= link names', async () => {
      window.history.replaceState(null, '', '/map?m=3548500');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-highlight')).toHaveAttribute('data-ibge', '3548500');
      });
    });

    it('drops an unknown municipality quietly', async () => {
      render(<MapComponent searchQuery="Atlântida" />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-layer')).toHaveTextContent('3 municipalities');
      });
      expect(screen.queryByTestId('municipality-highlight')).not.toBeInTheDocument();
    });

    it('should filter by biogas range', async () => {
      render(
        <MapComponent
          activeFilters={filters({
            minBiogas: 40_000_000,
            maxBiogas: 150_000_000,
            searchQuery: '',
            residueTypes: [],
            regions: [],
          })}
        />
      );
      act(() => { jest.advanceTimersByTime(1500); });

      // Should show municipalities with biogas between 40M and 150M
      await waitFor(() => {
        expect(screen.getByTestId('municipality-layer')).toBeInTheDocument();
      });
    });

    it('should filter by residue types', async () => {
      render(
        <MapComponent
          activeFilters={filters({
            minBiogas: undefined,
            maxBiogas: undefined,
            searchQuery: '',
            residueTypes: ['agricultural'],
            regions: [],
          })}
        />
      );
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-layer')).toBeInTheDocument();
      });
    });

    it('should filter by regions', async () => {
      render(
        <MapComponent
          activeFilters={filters({
            minBiogas: undefined,
            maxBiogas: undefined,
            searchQuery: '',
            residueTypes: [],
            regions: ['São Paulo', 'Campinas'],
          })}
        />
      );
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-layer')).toBeInTheDocument();
      });
    });

    it('should show filtered count vs total count', async () => {
      render(
        <MapComponent
          activeFilters={filters({
            minBiogas: 60_000_000,
            maxBiogas: undefined,
            searchQuery: '',
            residueTypes: [],
            regions: [],
          })}
        />
      );
      act(() => { jest.advanceTimersByTime(1500); });

      // No scenario switch needed: the map now opens on "Real", and
      // applyScenarioToProps leaves props untouched for the served scenarios
      // (they carry their own ch4_cp2b_n4_* columns rather than scaling the legacy
      // ones). So the fixture's raw total_biogas_m3_year is what the minBiogas
      // filter compares against — which is what the removed "Médio Prazo" click
      // used to arrange.

      // 1 matching SP municipality out of the 645 that make up São Paulo.
      // The denominator is the SP universe (lib/mapScope.SP_MUNICIPALITY_COUNT),
      // not the fixture length: the panel reports coverage of São Paulo, and the
      // collection also carries non-SP municipalities that are excluded from it.
      await waitFor(() => {
        expect(screen.getByTestId('municipality-count')).toHaveTextContent('1 / 645');
      });
    });

    it('should combine multiple filters', async () => {
      render(
        <MapComponent
          activeFilters={filters({
            minBiogas: 50_000_000,
            maxBiogas: undefined,
            searchQuery: '',
            residueTypes: ['agricultural'],
            regions: ['São Paulo'],
          })}
        />
      );
      act(() => { jest.advanceTimersByTime(1500); });

      // Multiple filters should all apply
      await waitFor(() => {
        expect(screen.getByTestId('municipality-layer')).toBeInTheDocument();
      });
    });
  });

  // Two regressions that were invisible from inside the component: picking a
  // residue emptied the map instead of narrowing it, and the MG beta layer drew
  // nothing at all in the default (SP) scope.
  describe('Residue filter + MG beta layer', () => {
    beforeEach(() => { mockDesktop = true; }); // the docked panel is drawn from md up

    const spWithCane = createMunicipalityFeature({
      ibge_code: '3505500',
      name: 'Barretos',
      ch4_cp2b_n4_m3_year: 1_000,
      sugarcane_biomass_tons_year: 600,
      ch4_cp2b_n4_sugarcane_m3_year: 600,
      ch4_cp2b_n4_cattle_m3_year: 400,
    });
    const spWithoutCane = createMunicipalityFeature({
      ibge_code: '3548500',
      name: 'Santos',
      ch4_cp2b_n4_m3_year: 500,
      ch4_cp2b_n4_rsu_m3_year: 500,
    });
    const betaMunicipality = createMunicipalityFeature({
      ibge_code: '3106200', // Belo Horizonte — MG, outside the canonical pipeline
      name: 'Belo Horizonte',
    });
    const disabledStateMunicipality = createMunicipalityFeature({
      ibge_code: '3304557',
      name: 'Rio de Janeiro',
    });

    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([
          spWithCane,
          spWithoutCane,
          betaMunicipality,
          disabledStateMunicipality,
        ]),
        loading: false,
        error: null,
      });
    });

    it('draws the beta municipalities in the SP scope, where the toggle lives', async () => {
      // MG remains as beta context, while states outside the public SP+MG rollout
      // are removed even if a stale payload contains them. The pilot ships hidden,
      // so opt into it first -- SP is the default focus on load.
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByText('2 municipalities')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('layer-toggle-mg-beta'));

      await waitFor(() => {
        expect(screen.getByText('3 municipalities')).toBeInTheDocument();
        expect(screen.getByTestId('municipality-count')).toHaveTextContent('2 / 645');
      });
    });

    it('starts with the MG pilot hidden so São Paulo is the first focus', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('layer-toggle-mg-beta')).toHaveTextContent('OFF');
      });
    });

    it('selects MG as an 853-municipality pilot scope', async () => {
      window.history.replaceState(null, '', '/?scope=31');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-count')).toHaveTextContent('1 / 853');
        expect(screen.getByText('1 municipalities')).toBeInTheDocument();
      });
    });

    it('keeps the MG quantitative ramp active when its context toggle is off', async () => {
      window.history.replaceState(null, '', '/?scope=31&type=livestock');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getAllByTestId('municipality-layer')[0]).toHaveAttribute(
          'data-paint-beta',
          'true',
        );
      });

      fireEvent.click(screen.getByTestId('layer-toggle-mg-beta'));

      await waitFor(() => {
        expect(screen.getAllByTestId('municipality-layer')[0]).toHaveAttribute(
          'data-paint-beta',
          'true',
        );
      });
    });

    it('preserves a validated urban bookmark when MG opens', async () => {
      window.history.replaceState(
        null,
        '',
        '/?scope=31&type=urban&r=rsu,rpo,sewage&metric=methane_m3',
      );
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getAllByTestId('municipality-layer')[0]).toHaveAttribute(
          'data-biomass-type',
          'urban',
        );
        expect(window.location.search).toContain('type=urban');
        expect(window.location.search).toContain('metric=methane_m3');
        expect(window.location.search).toContain('r=rsu');
        expect(window.location.search).not.toContain('rpo');
        expect(window.location.search).not.toContain('sewage');
      });
    });

    it('leaves the basemap, the guide and the scenario to the docked panel', async () => {
      mockDesktop = true;
      try {
        const { container } = render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });
        fireEvent.click(await screen.findByRole('button', { name: /^basemap:/ }));
        expect(screen.getByRole('button', { name: 'basemap: satelite' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Mapa base/ })).not.toBeInTheDocument();
        expect(within(screen.getByTestId('panel-guide')).getByRole('button', { name: 'Guia' })).toBeInTheDocument();
        // DesktopLeftPanel is mocked here, so a scenario control could only be the floating one.
        expect(container.querySelector('[data-tour="map-scenario"]')).not.toBeInTheDocument();
      } finally {
        mockDesktop = false;
      }
    });

    it('keeps the active sector and metric when switching to MG', async () => {
      window.history.replaceState(
        null,
        '',
        '/?type=urban&r=rsu,rpo,sewage&metric=methane_m3',
      );
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /^Escolher o lugar no mapa: São Paulo/ })).toBeInTheDocument();
      });
      goTo('Minas Gerais');

      await waitFor(() => {
        expect(window.location.search).toContain('scope=31');
        expect(window.location.search).toContain('type=urban');
        expect(window.location.search).toContain('metric=methane_m3');
        expect(window.location.search).toContain('r=rsu');
        expect(window.location.search).not.toContain('rpo');
        expect(window.location.search).not.toContain('sewage');
      });
    });

    it('narrows to the municipalities holding the selected residue', async () => {
      // Read from ?r= on mount, the same path a bookmarked filter takes.
      window.history.replaceState(null, '', '/?r=sugarcane');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-count')).toHaveTextContent('1 / 645');
      });

      // The MG pilot is off on load, so opt in to assert the beta row's behaviour.
      fireEvent.click(screen.getByTestId('layer-toggle-mg-beta'));

      await waitFor(() => {
        // Barretos has a cane share, Santos does not; the beta row survives as
        // flat context because it has no per-residue breakdown to test.
        expect(screen.getByTestId('municipality-count')).toHaveTextContent('1 / 645');
        expect(screen.getByText('2 municipalities')).toBeInTheDocument();
      });
    });

    it('keeps every municipality when nothing is selected', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        expect(screen.getByTestId('municipality-count')).toHaveTextContent('2 / 645');
      });
    });
  });

  describe('Props Handling', () => {
    beforeEach(() => { mockDesktop = true; }); // the docked panel is drawn from md up

    const sampleData = createMunicipalityCollection([
      createMunicipalityFeature(),
    ]);

    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({
        data: sampleData,
        loading: false,
        error: null,
      });
    });

    it('should use default biomass type', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        const layer = screen.getByTestId('municipality-layer');
        expect(layer).toHaveAttribute('data-biomass-type', 'total');
      });
    });

    it('should accept custom biomass type', async () => {
      render(<MapComponent biomassType="livestock" />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        const layer = screen.getByTestId('municipality-layer');
        expect(layer).toHaveAttribute('data-biomass-type', 'livestock');
      });
    });

    it('should use default opacity', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        const layer = screen.getByTestId('municipality-layer');
        expect(layer).toHaveAttribute('data-opacity', '0.55');
      });
    });

    it('should accept custom opacity', async () => {
      render(<MapComponent opacity={0.9} />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => {
        const layer = screen.getByTestId('municipality-layer');
        expect(layer).toHaveAttribute('data-opacity', '0.9');
      });
    });

    it('should handle callbacks for biomass type change', async () => {
      const handleBiomassTypeChange = jest.fn();
      render(<MapComponent onBiomassTypeChange={handleBiomassTypeChange} />);
      act(() => { jest.advanceTimersByTime(1500); });

      // Callback should be passed to DesktopLeftPanel
      await waitFor(() => {
        expect(screen.getByTestId('desktop-left-panel')).toBeInTheDocument();
      });
    });

    it('should handle callbacks for opacity change', async () => {
      const handleOpacityChange = jest.fn();
      render(<MapComponent onOpacityChange={handleOpacityChange} />);
      act(() => { jest.advanceTimersByTime(1500); });

      // Callback should be passed to DesktopLeftPanel
      await waitFor(() => {
        expect(screen.getByTestId('desktop-left-panel')).toBeInTheDocument();
      });
    });
  });

  describe('Edge Cases', () => {
    beforeEach(() => { mockDesktop = true; }); // the docked panel is drawn from md up

    it('should handle null data gracefully', () => {
      mockUseGeospatialData.mockReturnValue({
        data: null,
        loading: false,
        error: null,
      });

      render(<MapComponent />);

      expect(screen.getByText('Nenhum Dado Disponível')).toBeInTheDocument();
    });

    it('should handle empty features array', () => {
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([]),
        loading: false,
        error: null,
      });

      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(screen.getByText('Nenhum Dado Disponível')).toBeInTheDocument();
    });

    it('should handle all filters resulting in no matches', async () => {
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([
          createMunicipalityFeature({ total_biogas_m3_year: 10_000_000 }),
        ]),
        loading: false,
        error: null,
      });

      render(
        <MapComponent
          activeFilters={filters({
            minBiogas: 100_000_000, // No municipality meets this
            maxBiogas: undefined,
            searchQuery: '',
            residueTypes: [],
            regions: [],
          })}
        />
      );
      act(() => { jest.advanceTimersByTime(1500); });

      // See the note in "should show filtered count vs total count": the default
      // scenario is now "Real", which does not scale the legacy columns, so no
      // scenario switch is needed to read the fixture's raw values.

      // No match, against the fixed SP denominator.
      await waitFor(() => {
        expect(screen.getByTestId('municipality-count')).toHaveTextContent('0 / 645');
      });
    });
  });

  describe('Map analyses flag (MAP_ANALYSES_ENABLED)', () => {
    beforeEach(() => { mockDesktop = true; }); // the docked panel is drawn from md up

    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([createMunicipalityFeature()]),
        loading: false,
        error: null,
      });
    });

    it('hides the analyses and drops ?a= when the flag is off', async () => {
      window.history.replaceState(null, '', '/map?a=siting&m=3509502&scope=31');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      const panel = await screen.findByTestId('desktop-left-panel');
      expect(panel).toHaveAttribute('data-active-analysis', '');
      await waitFor(() => expect(window.location.search).not.toMatch(/(^|[?&])a=/));
      expect(window.location.search).toContain('m=3509502');
      expect(window.location.search).toContain('scope=31');
      expect(mockUseSitingIndicators).not.toHaveBeenCalledWith(true);
    });

    it('opens the analysis from ?a= when the flag is on, on the tab that lists it', async () => {
      mockAnalysesEnabled = true;
      window.history.replaceState(null, '', '/map?a=lacuna');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      const panel = await screen.findByTestId('desktop-left-panel');
      expect(panel).toHaveAttribute('data-active-analysis', 'lacuna');
      expect(panel).toHaveAttribute('data-tab', 'analyses');
      mockAnalysesEnabled = false;
    });
  });

  describe('Brazil scope (NEXT_PUBLIC_MONITOR_ENABLED)', () => {
    const spData = () => createMunicipalityCollection([createMunicipalityFeature()]);
    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({ data: spData(), loading: false, error: null });
    });

    it('stays SP-only with the switch off: no Brazil option, no Monitor request', async () => {
      mockDesktop = true;
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('desktop-left-panel')).toBeInTheDocument();
      expect(screen.queryByTestId('bbp-layer')).not.toBeInTheDocument();
      expect(mockUseReleases).not.toHaveBeenCalledWith(true);
      expect(screen.getByTestId('panel-monitor')).toBeEmptyDOMElement();
      // The tour's Monitor step has nothing to point at: no ribbon on phones, no anchor on the section.
      expect(document.querySelector('[data-tour="map-themes"]')).toBeNull();
      expect(mockUseReleases).not.toHaveBeenCalledWith(true);
      fireEvent.click(screen.getByRole('button', { name: /^Escolher o lugar no mapa: São Paulo/ }));
      expect(screen.getByRole('option', { name: /^Minas Gerais/ })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: /Brasil|Paraná/ })).not.toBeInTheDocument();
    });

    it('opens São Paulo when the link names no scope, and asks the Monitor for nothing', async () => {
      // São Paulo is the main view (Lucas, 2026-12-10). Its first load makes no /monitor
      // request: no releases, crops or geometry (1.47 MB) until Brazil or a crop is asked for.
      mockMonitorEnabled = true;
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('municipality-layer')).toBeInTheDocument();
      expect(screen.queryByTestId('bbp-layer')).not.toBeInTheDocument();
      expect(mockUseReleases).not.toHaveBeenCalledWith(true);
      expect(screen.getByRole('button', { name: /São Paulo/ })).toBeInTheDocument();
    });

    it.each([['sp', true], ['br', true], ['sp', false]])(
      'has one place control: the path, then the search from md up; before the tools on phones (%s, desktop %s)',
      async (scope, desktop) => {
        mockMonitorEnabled = true;
        mockDesktop = desktop;
        window.history.replaceState({}, '', `/pt-BR/map?scope=${scope}`);
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        const at = (selector: string) => document.querySelector(selector) as HTMLElement;
        await waitFor(() => expect(at('[data-tour="map-tools"]')).not.toBeNull());
        expect(document.querySelectorAll('[data-tour="map-scope"]')).toHaveLength(1);
        expect(document.querySelectorAll('[data-tour="map-search"]')).toHaveLength(1);
        const follows = (a: HTMLElement, b: HTMLElement) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        if (desktop) {
          expect(follows(at('[data-tour="map-scope"]'), at('[data-tour="map-search"]'))).toBe(true);
          expect(at('[data-tour="map-search"]').querySelector('input')).not.toBeNull();
        } else {
          // One button carries both.
          expect(at('[data-tour="map-search"]').contains(at('[data-tour="map-scope"]'))).toBe(true);
          expect(follows(at('[data-tour="map-search"]'), at('[data-tour="map-tools"]'))).toBe(true);
        }
      },
    );

    it('paints a Biomass Monitor crop over SP from the docked panel, with its key, and clears it', async () => {
      mockMonitorEnabled = true;
      mockDesktop = true;
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      // Opening the tab is the first Monitor request.
      const row = within(await screen.findByTestId('panel-monitor'));
      expect(mockUseReleases).not.toHaveBeenCalledWith(true);
      fireEvent.click(screen.getByRole('button', { name: 'tab monitor' }));
      expect(mockUseReleases).toHaveBeenCalledWith(true);
      fireEvent.click(await row.findByRole('radio', { name: 'Cana-de-açúcar' }));

      expect(await screen.findByRole('heading', { name: /Cana-de-açúcar · Área · 2024/ })).toBeInTheDocument();
      expect(screen.queryByTestId('map-legend')).not.toBeInTheDocument();
      expect(new URLSearchParams(window.location.search).get('crop')).toBe('sugarcane');
      // Still São Paulo, still the CP2B layer under the crop.
      expect(screen.getByTestId('municipality-layer')).toBeInTheDocument();

      fireEvent.click(row.getByRole('button', { name: 'Voltar ao potencial' }));
      expect(await screen.findByTestId('map-legend')).toBeInTheDocument();
      expect(new URLSearchParams(window.location.search).has('crop')).toBe(false);
    });

    it('switches dots to the choropleth when a crop is picked, in the URL too', async () => {
      mockMonitorEnabled = true;
      mockDesktop = true;
      window.history.replaceState(null, '', '/map?scope=sp&mode=dots');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('visualization-mode-select')).toHaveValue('dots');
      const row = within(screen.getByTestId('panel-monitor'));
      fireEvent.click(screen.getByRole('button', { name: 'tab monitor' }));
      fireEvent.click(await row.findByRole('radio', { name: 'Cana-de-açúcar' }));

      await waitFor(() => expect(new URLSearchParams(window.location.search).get('crop')).toBe('sugarcane'));
      expect(screen.getByTestId('visualization-mode-select')).toHaveValue('choropleth');
      expect(new URLSearchParams(window.location.search).get('mode')).toBe('choropleth');
    });

    it('paints a herd over SP from the bar, with its key and click panel', async () => {
      mockMonitorEnabled = true;
      mockDesktop = true;
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([createMunicipalityFeature({ name: 'Santos', ibge_code: '3548500' })]),
        loading: false,
        error: null,
      });
      window.history.replaceState(null, '', '/map?scope=sp');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      const row = within(await screen.findByTestId('panel-monitor'));
      fireEvent.click(screen.getByRole('button', { name: 'tab monitor' }));
      fireEvent.click(row.getByRole('button', { name: /^Pecuária/ }));
      fireEvent.click(await row.findByRole('radio', { name: 'Bovinos' }));

      // The classes are the state's own.
      expect(mockUseFeedstockMap).toHaveBeenCalledWith({ variable: 'bovino', uf: 'SP' });
      expect(await screen.findByRole('heading', { name: /Bovinos · Efetivo · 2024/ })).toBeInTheDocument();
      expect(screen.getByTestId('map-legend-box')).toHaveTextContent('Fonte: PPM (IBGE)');
      expect(row.getByText(/cabeças de bovinos em 2024/)).toBeInTheDocument();
      // No value is "sem dado" here: the route serves its zeros.
      expect(screen.getByText('Sem dado')).toBeInTheDocument();
      const search = new URLSearchParams(window.location.search);
      expect(search.get('feed')).toBe('bovino');
      expect(search.get('feed_year')).toBe('2024');
      expect(search.has('crop')).toBe(false);

      // A click shows the herd as served, ranked within SP: the card, then the full panel.
      fireEvent.click(await screen.findByRole('button', { name: 'municipality click' }));
      const card = within(await screen.findByTestId('map-result-card'));
      expect(card.getByText('Bovinos em 2024')).toBeInTheDocument();
      expect(card.getByText(/º de \d+ municípios com valor em SP/)).toBeInTheDocument();
      fireEvent.click(card.getByRole('button', { name: 'Ver perfil completo' }));
      expect(await screen.findByText('1.200')).toBeInTheDocument();
      expect(screen.getByText('PPM (IBGE), 2024, como publicado')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ver o perfil de biogás' })).toBeInTheDocument();

      // Picking a crop drops the herd.
      fireEvent.click(row.getByRole('button', { name: /^Agricultura/ }));
      fireEvent.click(row.getByRole('radio', { name: 'Cana-de-açúcar' }));
      await waitFor(() => expect(new URLSearchParams(window.location.search).has('feed')).toBe(false));
      expect(new URLSearchParams(window.location.search).get('crop')).toBe('sugarcane');
    });

    it('keeps a herd painted from SP into Brasil, at municipality level', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=sp&feed=suino_total&feed_year=2023');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      await waitFor(() => expect(mockUseFeedstockMap).toHaveBeenCalledWith({ variable: 'suino_total', year: 2023, uf: 'SP' }));

      await screen.findByRole('button', { name: /^Escolher o lugar no mapa/ });
      goTo('Brasil');
      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      await waitFor(() => {
        const br = new URLSearchParams(window.location.search);
        expect(br.get('feed')).toBe('suino_total');
        expect(br.get('feed_year')).toBe('2023');
        expect(br.get('level')).toBe('municipality');
      });
    });

    it.each([
      ['another tab', () => fireEvent.click(screen.getByRole('button', { name: 'tab layers' }))],
      ['another scope', () => {
        goTo('Brasil');
      }],
    ])('stops playing the years on %s, and does not start again by itself', async (_where, leave) => {
      mockMonitorEnabled = true;
      mockDesktop = true;
      const year = () => new URLSearchParams(window.location.search).get('feed_year');
      const pass = () => act(() => { jest.advanceTimersByTime(1000); });
      window.history.replaceState(null, '', '/map?scope=sp&feed=bovino');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      fireEvent.click(await screen.findByRole('button', { name: 'Ver os anos' }));
      expect(year()).toBe('2022');
      pass();
      expect(year()).toBe('2023');
      leave();
      pass();
      pass();
      expect(year()).toBe('2023');
      fireEvent.click(screen.getByRole('button', { name: 'tab monitor' }));
      pass();
      expect(year()).toBe('2023');
    });

    it('shows the crop of a municipality clicked in SP, with a way back to its biogas profile', async () => {
      mockMonitorEnabled = true;
      mockDesktop = true;
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([createMunicipalityFeature({ name: 'Santos', ibge_code: '3548500' })]),
        loading: false,
        error: null,
      });
      window.history.replaceState(null, '', '/map?scope=sp&crop=sugarcane');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await screen.findByRole('heading', { name: /Cana-de-açúcar · Área · 2024/ });
      fireEvent.click(await screen.findByRole('button', { name: 'municipality click' }));
      // The short card first; the Monitor's panel is its full profile: the value and the PAM series.
      expect(within(await screen.findByTestId('map-result-card')).getByRole('heading', { name: 'Santos, SP' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Ao longo do tempo' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Ver perfil completo' }));
      const back = await screen.findByRole('button', { name: 'Ver o perfil de biogás' });
      expect(screen.getByRole('heading', { name: 'Ao longo do tempo' })).toBeInTheDocument();
      const picked = new URLSearchParams(window.location.search).get('m');
      expect(picked).not.toBeNull();

      // Back to biogas: the crop goes, the municipality stays, its profile opens.
      fireEvent.click(back);
      await waitFor(() => expect(new URLSearchParams(window.location.search).has('crop')).toBe(false));
      expect(new URLSearchParams(window.location.search).get('m')).toBe(picked);
      expect(screen.queryByRole('button', { name: 'Ver o perfil de biogás' })).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Ao longo do tempo' })).not.toBeInTheDocument();
    });

    it('carries the picked municipality from SP into Brasil, at municipality level', async () => {
      mockMonitorEnabled = true;
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([createMunicipalityFeature({ name: 'Santos', ibge_code: '3548500' })]),
        loading: false,
        error: null,
      });
      window.history.replaceState(null, '', '/map?scope=sp&m=3548500');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      await waitFor(() => expect(screen.getByTestId('municipality-highlight')).toHaveAttribute('data-ibge', '3548500'));

      await screen.findByRole('button', { name: /^Escolher o lugar no mapa/ });
      goTo('Brasil');
      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      await waitFor(() => {
        const br = new URLSearchParams(window.location.search);
        expect(br.get('area')).toBe('3548500');
        expect(br.get('level')).toBe('municipality');
      });
    });

    it('opens in Brazil with scope=br: the bbp layer, no CP2B layer or request', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=br');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      // The CP2B collection is asked for with its request switched off.
      expect(mockUseGeospatialData).toHaveBeenLastCalledWith(false);
      expect(screen.queryByTestId('municipality-layer')).not.toBeInTheDocument();
      expect(screen.queryByTestId('desktop-left-panel')).not.toBeInTheDocument();
      expect(mockUseReleases).toHaveBeenCalledWith(true);
      // The scope reads Brasil, and the Monitor's view is in the URL.
      expect(screen.getByRole('button', { name: /Brasil/ })).toBeInTheDocument();
      await waitFor(() => expect(window.location.search).toContain('crop=sugarcane'));
      // The crop key, in SP's look, replaces the CP2B legends (jsdom is a phone: a chip opens it).
      fireEvent.click(screen.getByRole('button', { name: 'Legenda' }));
      expect(screen.getByRole('heading', { name: /Cana-de-açúcar · Área · 2024/ })).toBeInTheDocument();
      expect(screen.queryByTestId('map-legend')).not.toBeInTheDocument();
    });

    it('puts the Brazil controls in the phone Mapa sheet', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=br');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      fireEvent.click(await screen.findByRole('button', { name: /^Mapa$/ }));
      expect(await screen.findByLabelText('Cultura')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Municípios/ })).not.toBeInTheDocument();
    });

    it('has the source of the area and the way to the Monitor in the phone Mapa sheet, and the ratio’s own colours on the legend button', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=br&crop=soybean');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      const chip = () => screen.getByRole('button', { name: 'Legenda' }).querySelector('span')!.style.background;
      fireEvent.click(await screen.findByRole('button', { name: /^Mapa$/ }));
      const sources = within(await screen.findByRole('group', { name: 'Área segundo' }));
      const amounts = chip();
      fireEvent.click(sources.getByRole('button', { name: 'Razão' }));
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('source')).toBe('ratio'));
      expect(screen.getByRole('link', { name: 'Abrir no Monitor de Biomassa' })).toHaveAttribute('href', expect.stringContaining('source=ratio'));
      await waitFor(() => expect(chip()).not.toBe(amounts));
      expect(chip()).toMatch(/rgb\(192, 97, 11\)|#C0610B/i);
    });

    it.each(['br', 'pr', 'sul'])('offers the national layers and the opacity in the phone Camadas sheet (%s)', async (scope) => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', `/map?scope=${scope}`);
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      const tab = await screen.findByRole('button', { name: /^Camadas/ });
      expect(tab).toHaveTextContent(/^Camadas$/);
      fireEvent.click(tab);
      // Only what draws here: no São Paulo layer, no CP2B base.
      expect(screen.getAllByRole('checkbox')).toHaveLength(BRAZIL_LAYER_IDS.size);
      expect(screen.queryByRole('checkbox', { name: 'Rodovias federais' })).not.toBeInTheDocument();
      expect(screen.queryByText(/\/ 645/)).not.toBeInTheDocument();
      fireEvent.change(screen.getByRole('slider', { name: 'Opacidade do mapa' }), { target: { value: '0.3' } });
      expect(screen.getByTestId('bbp-layer')).toHaveAttribute('data-opacity', '0.3');
      fireEvent.click(screen.getByRole('checkbox', { name: 'Usinas de biogás' }));
      expect(screen.getByRole('checkbox', { name: 'Usinas de biogás' })).toBeChecked();
      if (scope !== 'sul') expect(await screen.findByTestId('infrastructure-layer-biogas_plant')).toBeInTheDocument();
      expect(tab).toHaveTextContent('(1)');
    });

    it('says on phones that a national layer has nothing in the state', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=pr');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      fireEvent.click(await screen.findByRole('button', { name: /^Camadas/ }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Compressão de gás' }));
      fireEvent.click(await screen.findByTestId('infrastructure-layer-compression_station'));
      expect(screen.getByText('Compressão de gás indisponível')).toBeInTheDocument();
    });

    it('opens an old CP2B link in São Paulo, as before', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?mode=choropleth&r=sugarcane');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('municipality-layer')).toBeInTheDocument();
      expect(screen.queryByTestId('bbp-layer')).not.toBeInTheDocument();
      expect(mockUseReleases).not.toHaveBeenCalledWith(true);
    });

    it.each(['br', 'pr', 'sul'])('covers the basemap as much as the opacity says (%s)', async (scope) => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', `/map?scope=${scope}`);
      render(<MapComponent opacity={0.4} />);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(await screen.findByTestId('bbp-layer')).toHaveAttribute('data-opacity', '0.4');
    });

    it('greys the tools out with "SP e MG" and jumps to São Paulo on a click', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=br');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      const tools = await screen.findByRole('button', { name: /SP e MG/ });
      fireEvent.click(tools);
      expect(await screen.findByTestId('municipality-layer')).toBeInTheDocument();
      expect(screen.queryByTestId('bbp-layer')).not.toBeInTheDocument();
      const params = new URLSearchParams(window.location.search);
      expect(params.get('scope')).toBe('sp');
      // The Monitor's view leaves an SP link.
      expect(params.has('crop')).toBe(false);
    });

    it('switches from SP to Brazil from the scope menu', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=sp');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await screen.findByRole('button', { name: /^Escolher o lugar no mapa/ });
      goTo('Brasil');
      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      expect(new URLSearchParams(window.location.search).get('scope')).toBe('br');
    });

    it('keeps the CP2B view out of a Brazil link and brings it back to SP', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=sp&mode=choropleth&type=urban&r=rsu&metric=methane_m3');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await screen.findByRole('button', { name: /^Escolher o lugar no mapa/ });
      goTo('Brasil');
      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      const br = new URLSearchParams(window.location.search);
      expect(br.get('scope')).toBe('br');
      for (const key of ['mode', 'type', 'r', 'metric', 'a', 'tool', 'q', 'm']) expect(br.has(key)).toBe(false);

      await screen.findByRole('button', { name: /^Escolher o lugar no mapa/ });
      goTo('São Paulo');
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('scope')).toBe('sp'));
      const sp = new URLSearchParams(window.location.search);
      expect(sp.get('mode')).toBe('choropleth');
      expect(sp.get('type')).toBe('urban');
      expect(sp.get('r')).toBe('rsu');
      expect(sp.has('crop')).toBe(false);
    });

    it('drops CP2B parameters from a Brazil link on open', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=br&mode=choropleth&r=sugarcane');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      await waitFor(() => expect(new URLSearchParams(window.location.search).has('mode')).toBe(false));
      const br = new URLSearchParams(window.location.search);
      expect(br.has('r')).toBe(false);
      expect(br.get('scope')).toBe('br');
    });

    it('brings ?a= back with the analysis on the way back from Brazil', async () => {
      mockMonitorEnabled = true;
      mockAnalysesEnabled = true;
      mockDesktop = true;
      window.history.replaceState(null, '', '/map?scope=sp&a=lacuna');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await screen.findByRole('button', { name: /^Escolher o lugar no mapa/ });
      goTo('Brasil');
      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      expect(new URLSearchParams(window.location.search).has('a')).toBe(false);

      await screen.findByRole('button', { name: /^Escolher o lugar no mapa/ });
      goTo('São Paulo');
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('a')).toBe('lacuna'));
      expect(await screen.findByTestId('desktop-left-panel')).toHaveAttribute('data-active-analysis', 'lacuna');
      mockAnalysesEnabled = false;
    });

    it('writes scope=sp for an old SP link, so dropping its pick later does not reopen Brazil', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?m=3550308');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('municipality-layer')).toBeInTheDocument();
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('scope')).toBe('sp'));
      expect(mockUseGeospatialData).toHaveBeenLastCalledWith(true);
    });

    it('opens a Brazil link that names a tool without the tool, and drops its parameters', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=br&tool=land&lat=-21.2&lng=-47.8');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      expect(screen.queryByTestId('land-around-layer')).not.toBeInTheDocument();
      await waitFor(() => expect(new URLSearchParams(window.location.search).has('tool')).toBe(false));
      expect(mockUseTruckReach).not.toHaveBeenCalledWith(expect.anything(), true);
    });

    describe('md and up', () => {
      beforeEach(() => {
        mockDesktop = true;
        mockMonitorEnabled = true;
        window.history.replaceState(null, '', '/map?scope=br');
      });

      it('shows the same docked panel as SP, on the Monitor, with the legend over the map', async () => {
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        const panel = await screen.findByRole('complementary', { name: 'Biomassa · Brasil' });
        expect(panel).toHaveAttribute('data-testid', 'desktop-left-panel');
        expect(panel).toHaveAttribute('data-tab', 'monitor');
        expect(await within(panel).findByRole('group', { name: 'Dividir por' })).toBeInTheDocument();
        // The crop, quantity and year are here too, once each.
        expect(within(panel).getByRole('radio', { name: 'Cana-de-açúcar' })).toHaveAttribute('aria-checked', 'true');
        expect(within(panel).getAllByRole('group', { name: 'Mostrar' })).toHaveLength(1);
        expect(within(panel).getAllByText('Ano')).toHaveLength(1);
        // The tools show muted, with the way to São Paulo.
        expect(within(panel).getByRole('button', { name: 'Comparar dois' })).toBeDisabled();
        expect(within(panel).getByRole('button', { name: 'Ver São Paulo' })).toBeInTheDocument();
        // /map paints PAM, filled: no source or display switch in its window (the Monitor page keeps them).
        expect(within(panel).queryByRole('group', { name: 'Fonte' })).not.toBeInTheDocument();
        expect(within(panel).queryByRole('group', { name: 'Exibição' })).not.toBeInTheDocument();
        // The key is SP's (CropLegend), on cana by default.
        expect(within(screen.getByTestId('map-legend-box')).getByRole('heading', { name: /Cana-de-açúcar · Área · 2024/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Legenda' })).not.toBeInTheDocument();
      });

      it('draws the national layers over Brasil and locks the ones loaded for SP', async () => {
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        await screen.findByRole('complementary', { name: 'Biomassa · Brasil' });
        // Delivery points carry their state, so Brasil can ask for all of them.
        expect(screen.getByTestId('layer-toggle-gas_delivery_point')).toBeEnabled();
        expect(screen.getByTestId('layer-toggle-highway_federal')).toBeDisabled();
        expect(screen.getByTestId('layer-toggle-municipalities')).toHaveTextContent('OFF');
        expect(screen.getByTestId('layer-toggle-municipalities')).toBeDisabled();
        fireEvent.click(screen.getByTestId('layer-toggle-biogas_plant'));
        expect(await screen.findByTestId('infrastructure-layer-biogas_plant')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('layer-toggle-transmission_line'));
        expect(await screen.findByTestId('infrastructure-layer-transmission_line')).toBeInTheDocument();
      });

      it('opens the short card on a bbp click, and the full panel from it and back', async () => {
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        fireEvent.click(await screen.findByRole('button', { name: 'bbp click' }));
        expect(within(await screen.findByTestId('map-result-card')).getByRole('heading', { name: 'Mato Grosso' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Ver perfil completo' }));
        expect(await screen.findByRole('heading', { name: 'Ao longo do tempo' })).toBeInTheDocument();
        expect(screen.queryByTestId('map-result-card')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Voltar ao resumo' }));
        expect(await screen.findByTestId('map-result-card')).toBeInTheDocument();
        expect(new URLSearchParams(window.location.search).get('area')).toBe('MT');
      });
    });

    it('on phones gives the focus to the profile, not to the card that is leaving', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=br');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      fireEvent.click(await screen.findByRole('button', { name: 'bbp click' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Ver perfil completo' }));
      await screen.findByRole('heading', { name: 'Ao longo do tempo' });
      act(() => { jest.advanceTimersByTime(600); });
      expect(screen.queryByTestId('map-result-card')).not.toBeInTheDocument();
      expect(document.activeElement).toHaveAttribute('id', 'map-profile-title');
    });

    it('opens the place panel on a click, selecting with area= (jsdom is a phone: the sheet)', async () => {
      mockMonitorEnabled = true;
      window.history.replaceState(null, '', '/map?scope=br');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      fireEvent.click(await screen.findByRole('button', { name: 'bbp click' }));
      await waitFor(() => expect(screen.getByTestId('bbp-layer')).toHaveAttribute('data-selected', 'MT'));
      expect(new URLSearchParams(window.location.search).get('area')).toBe('MT');
      // Brazil selects with the Monitor's area=, never with /map's m=.
      expect(window.location.search).not.toMatch(/(^|[?&])m=/);
      // The heading takes the profile id, for the focus after a pick.
      expect(await screen.findByRole('heading', { name: 'Mato Grosso' })).toHaveAttribute('id', 'map-profile-title');

      // Escape drops the pick.
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(screen.getByTestId('bbp-layer')).toHaveAttribute('data-selected', ''));
    });
  });

  describe('A place without the biogas calculation, and the search', () => {
    beforeEach(() => {
      mockMonitorEnabled = true;
      mockDesktop = true;
      mockToolAccess = 'allowed';
      mockUsePlaceCrops.mockClear();
      mockUseGeospatialData.mockClear();
      mockUseGeospatialData.mockImplementation((on: boolean) => ({
        data: on
          ? createMunicipalityCollection([
              createMunicipalityFeature({ name: 'Santos', ibge_code: '3548500' }),
              createMunicipalityFeature({ name: 'Ribeirão Preto', ibge_code: '3543402' }),
              createMunicipalityFeature({ name: 'Belo Horizonte', ibge_code: '3106200' }),
            ])
          : undefined,
        loading: false,
        error: null,
      }));
    });
    afterEach(() => { mockDesktop = false; mockMonitorEnabled = false; mockCropYears = false; mockPlaceLoading = false; mockPending = []; mockFailed = []; mockUseGeospatialData.mockReset(); });
    const open = async (query: string) => {
      window.history.replaceState(null, '', `/map?${query}`);
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      return screen.findByTestId('desktop-left-panel');
    };
    const search = (text: string) => {
      const input = screen.getByRole('combobox', { name: 'Buscar região, estado ou município' });
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: text } });
      fireEvent.keyDown(input, { key: 'Enter' });
    };

    it.each([['pr', 'Paraná'], ['sul', 'Sul'], ['df', 'Distrito Federal']])('opens %s on the Monitor and asks for no biogas number', async (scope, name) => {
      const panel = await open(`scope=${scope}`);
      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      expect(panel).toHaveAccessibleName(`Biomassa · ${name}`);
      expect(panel).toHaveAttribute('data-tab', 'monitor');
      expect(screen.queryByTestId('municipality-layer')).not.toBeInTheDocument();
      expect(screen.queryByTestId('map-legend')).not.toBeInTheDocument();
      for (const mock of [mockUseGeospatialData, mockUseSitingIndicators, mockUseLandCover]) expect(mock).not.toHaveBeenCalledWith(true);
      expect(linkParams().get('scope')).toBe(scope);
      expect(within(screen.getByTestId('map-legend-box')).getByText(new RegExp(name))).toBeInTheDocument();
      // Only the country is divided by region or state.
      expect(screen.queryByRole('group', { name: 'Dividir por' })).not.toBeInTheDocument();
    });

    it('says the calculation is not ready in Potencial, Municípios and Projeto, one click from the Monitor', async () => {
      mockRealPanel = true;
      try {
        window.history.replaceState(null, '', '/map?scope=pr');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });
        for (const name of ['Potencial', 'Municípios', 'Projeto']) {
          fireEvent.click(await screen.findByRole('tab', { name }));
          const page = within(screen.getByRole('tabpanel'));
          expect(page.getByText('Cálculo em desenvolvimento para este estado.')).toBeInTheDocument();
          fireEvent.click(page.getByRole('button', { name: 'Abrir o Monitor' }));
          expect(screen.getByRole('tab', { name: 'Monitor' })).toHaveAttribute('aria-selected', 'true');
        }
        expect(mockUseGeospatialData).not.toHaveBeenCalledWith(true);
      } finally {
        mockRealPanel = false;
      }
    });

    describe('the panel on the way back to São Paulo', () => {
      const tabOf = () => screen.getByTestId('desktop-left-panel').getAttribute('data-tab');
      /** Through the country, as the place menu goes from another state. */
      const toSaoPaulo = () => {
        if (linkParams().get('scope') !== 'br') goTo('Brasil');
        goTo('São Paulo');
      };
      const tab = (name: string) => fireEvent.click(screen.getByRole('button', { name: `tab ${name}` }));

      it.each(['potential', 'analyses', 'layers'])('goes back to the tab before the Monitor-only place (%s)', async (name) => {
        await open('scope=sp');
        tab(name);
        search('parana');
        tab('monitor');
        search('santa catarina');
        toSaoPaulo();
        await waitFor(() => expect(linkParams().get('scope')).toBe('sp'));
        expect(tabOf()).toBe(name);
      });

      it('leaves an empty Monitor for Potencial when the page opened on the other place', async () => {
        await open('scope=pr');
        toSaoPaulo();
        expect(tabOf()).toBe('potential');
      });

      it.each(['crop=soybean', 'feed=bovino'])('stays on the Monitor while it paints the map (%s)', async (pick) => {
        await open(`scope=sp&${pick}`);
        search('parana');
        toSaoPaulo();
        expect(tabOf()).toBe('monitor');
      });

      it('paints no ranking under Camadas after Brasil', async () => {
        await open('scope=sp');
        tab('municipalities');
        await waitFor(() => expect(linkParams().get('view')).toBe('municipalities'));
        goTo('Brasil');
        tab('layers');
        toSaoPaulo();
        await waitFor(() => expect(linkParams().get('scope')).toBe('sp'));
        expect(linkParams().has('view')).toBe(false);
        expect(tabOf()).toBe('layers');
      });

      it.each(['Brasil', 'Paraná'])('brings the ranking back with its tab after %s', async (name) => {
        await open('scope=sp');
        tab('municipalities');
        if (name === 'Brasil') goTo(name); else search('parana');
        expect(linkParams().has('view')).toBe(false);
        toSaoPaulo();
        await waitFor(() => expect(linkParams().get('view')).toBe('municipalities'));
        expect(tabOf()).toBe('municipalities');
      });
    });

    describe('between two picks of the Monitor', () => {
      const show = async (query: string) => {
        mockCropYears = true;
        window.history.replaceState(null, '', `/map?${query}`);
        const view = render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });
        await screen.findByTestId('desktop-left-panel');
        return { arrive: () => { mockPending = []; view.rerender(<MapComponent />); } };
      };
      const panel = () => within(screen.getByTestId('panel-monitor'));
      const legend = () => screen.getByTestId('map-legend-box').textContent;
      const top = () => screen.queryByTestId('monitor-top-card')?.textContent;
      const pickCrop = (name: RegExp) => fireEvent.click(panel().getAllByRole('radio', { name })[0]);
      const pickCattle = () => {
        fireEvent.click(panel().getByRole('button', { name: /^Pecuária/ }));
        fireEvent.click(panel().getByRole('radio', { name: 'Bovinos' }));
      };
      const backToCrops = () => fireEvent.click(panel().getByRole('button', { name: /^Agricultura/ }));
      const CANE = 'crop=sugarcane&year=2024';

      it.each<[string, string, string, () => void, RegExp]>([
        ...['sp', 'mg', 'pr', 'sul', 'br'].flatMap((place): [string, string, string, () => void, RegExp][] => [
          [`crop to crop in ${place}`, `scope=${place}&${CANE}`, 'soybean', () => pickCrop(/^Soja/), /Soja · Área/],
          [`crop to herd in ${place}`, `scope=${place}&${CANE}`, 'bovino', pickCattle, /Bovinos · Efetivo/],
          [`herd to crop in ${place}`, `scope=${place}&feed=bovino`, 'soybean', () => { backToCrops(); pickCrop(/^Soja/); }, /Soja · Área/],
        ]),
        ['herd to herd', 'scope=sp&feed=bovino', 'suino_total', () => fireEvent.click(panel().getByRole('radio', { name: 'Suínos' })), /Suínos/],
        ['area to production', `scope=sp&${CANE}`, 'sugarcane/production', () => fireEvent.click(panel().getByRole('button', { name: 'Produção' })), /Cana-de-açúcar · Produção/],
        ['declared to satellite', `scope=sp&${CANE}`, 'sugarcane/mapbiomas', () => fireEvent.click(panel().getByRole('button', { name: 'Satélite' })), /MapBiomas/],
      ])('keeps the paint and its own words until the next is in: %s', async (_what, query, next, change, after) => {
        const { arrive } = await show(query);
        await waitFor(() => expect(top()).toBeTruthy());
        const [words, card, paint] = [legend(), top(), mockPaints.at(-1)];
        expect(paint).toEqual(expect.any(Function));
        expect(screen.getByTestId('monitor-total')).toBeInTheDocument();
        const from = mockPaints.length;
        mockPending = [next];
        change();
        expect(new Set(mockPaints.slice(from))).toEqual(new Set([paint]));
        expect(legend()).toBe(words);
        expect(top()).toBe(card);
        // The panel already names the next pick, so the old total waits.
        expect(screen.queryByTestId('monitor-total')).not.toBeInTheDocument();
        arrive();
        await waitFor(() => expect(legend()).toMatch(after));
        // One change of colours, never the potential's.
        expect(new Set(mockPaints.slice(from)).size).toBe(2);
        expect(mockPaints.slice(from)).not.toContain(null);
        expect(screen.getByTestId('monitor-total')).toBeInTheDocument();
      });

      it.each([['sp', 'm=3548500'], ['pr', 'area=4113700']])('keeps the open card of %s with the paint it tells of', async (place, city) => {
        await show(`scope=${place}&${CANE}&${city}`);
        const card = (await screen.findByTestId('map-result-card')).textContent;
        mockPending = ['sugarcane/production', 'soybean', 'bovino'];
        fireEvent.click(panel().getByRole('button', { name: 'Produção' }));
        expect(screen.getByTestId('map-result-card').textContent).toBe(card);
        pickCrop(/^Soja/);
        expect(screen.getByTestId('map-result-card').textContent).toBe(card);
        pickCattle();
        expect(screen.getByTestId('map-result-card').textContent).toBe(card);
      });

      it('fades once to the change of the next crop, not by way of its values', async () => {
        const { arrive } = await show(`scope=sp&${CANE}&change=1`);
        await waitFor(() => expect(legend()).toMatch(/Cana-de-açúcar/));
        const [words, from] = [legend(), mockPaints.length];
        mockPending = ['soybean'];
        pickCrop(/^Soja/);
        expect(legend()).toBe(words);
        arrive();
        expect(legend()).toMatch(/Soja/);
        expect(new Set(mockPaints.slice(from)).size).toBe(2);
      });

      it.each(['sp', 'pr', 'br'])('paints the ratio in %s, with its own key, no total and no largest place, and links to it on the Monitor', async (place) => {
        await show(`scope=${place}&${CANE}`);
        await waitFor(() => expect(top()).toBeTruthy());
        const before = mockPaints.at(-1);
        fireEvent.click(panel().getByRole('button', { name: 'Razão' }));
        await waitFor(() => expect(legend()).toMatch(/Cana-de-açúcar · Satélite ÷ IBGE · 2024/));
        expect(mockPaints.at(-1)).not.toBe(before);
        expect(legend()).toMatch(/MapBiomas e PAM \(IBGE\)/);
        expect(screen.queryByTestId('monitor-total')).not.toBeInTheDocument();
        expect(top()).toBeUndefined();
        const link = panel().getByRole('link', { name: 'Abrir no Monitor de Biomassa' }).getAttribute('href') as string;
        expect(Object.fromEntries(new URL(link, 'http://x').searchParams)).toMatchObject({ crop: 'sugarcane', qty: 'area', source: 'ratio', year: '2024', level: 'municipality' });
      });

      it.each(['sp', 'pr', 'br'])('leaves the change behind when the ratio is chosen in %s', async (place) => {
        await show(`scope=${place}&${CANE}&change=1`);
        await waitFor(() => expect(linkParams().get('change')).toBe('1'));
        fireEvent.click(panel().getByRole('button', { name: 'Razão' }));
        await waitFor(() => expect(linkParams().get('source')).toBe('ratio'));
        expect(linkParams().has('change')).toBe(false);
        fireEvent.click(panel().getByRole('button', { name: 'IBGE' }));
        expect(linkParams().has('change')).toBe(false);
      });

      it('has no Monitor link for a herd, which that page does not have', async () => {
        await show('scope=sp&feed=bovino');
        expect(panel().queryByRole('link', { name: 'Abrir no Monitor de Biomassa' })).not.toBeInTheDocument();
      });

      it('forgets the crop when the map goes back to the potential', async () => {
        await show(`scope=sp&${CANE}`);
        await waitFor(() => expect(top()).toBeTruthy());
        fireEvent.click(panel().getByRole('button', { name: 'Voltar ao potencial' }));
        const from = mockPaints.length;
        mockPending = ['soybean'];
        fireEvent.click(screen.getByRole('button', { name: 'tab monitor' }));
        pickCrop(/^Soja/);
        expect(new Set(mockPaints.slice(from))).toEqual(new Set([null]));
        expect(screen.queryByText(/Cana-de-açúcar · Área/)).not.toBeInTheDocument();
      });

      it('holds nothing from one place to the next', async () => {
        await show(`scope=pr&${CANE}`);
        await waitFor(() => expect(top()).toBeTruthy());
        mockPending = ['sugarcane'];
        const from = mockPaints.length;
        goTo('Santa Catarina');
        expect(new Set(mockPaints.slice(from))).toEqual(new Set([null]));
        expect(top()).toBeUndefined();
      });

      it.each([['sp', 'soybean', () => pickCrop(/^Soja/)], ['pr', 'soybean', () => pickCrop(/^Soja/)], ['sp', 'bovino', pickCattle]])('lets go in %s when the request for %s fails', async (place, next, change) => {
        await show(`scope=${place}&${CANE}`);
        await waitFor(() => expect(top()).toBeTruthy());
        mockFailed = [next];
        change();
        expect(mockPaints.at(-1)).toBeNull();
        expect(top()).toBeUndefined();
      });

      it('does not play on while the next crop loads', async () => {
        await show(`scope=sp&${CANE}`);
        await waitFor(() => expect(top()).toBeTruthy());
        mockPending = ['sugarcane'];
        fireEvent.click(await screen.findByRole('button', { name: 'Ver os anos' }));
        act(() => { jest.advanceTimersByTime(5000); });
        expect(linkParams().get('year')).toBe('2022');
      });
    });

    describe('Back and Forward', () => {
      const tabOf = () => screen.getByTestId('desktop-left-panel').getAttribute('data-tab');
      /** Presses the button and waits for the browser to say so (jsdom does it later). */
      const travel = async (step: 'back' | 'forward') => {
        jest.useRealTimers();
        await act(async () => {
          const arrived = new Promise((done) => window.addEventListener('popstate', done, { once: true }));
          window.history[step]();
          await arrived;
        });
      };
      afterEach(() => { jest.useFakeTimers(); });
      const settled = async (key: string, value: string | null) => waitFor(() => expect(linkParams().get(key)).toBe(value));

      it('adds one entry per place and per searched city, and none for the rest', async () => {
        await open('scope=sp');
        const start = window.history.length;
        search('parana');
        await settled('crop', 'sugarcane');
        expect(window.history.length).toBe(start + 1);
        // The same place again, a tab, a crop and a year are not trips.
        search('parana');
        fireEvent.click(screen.getByRole('button', { name: 'tab layers' }));
        fireEvent.click(within(screen.getByTestId('panel-monitor')).getByRole('radio', { name: /^Soja/ }));
        await settled('crop', 'soybean');
        expect(window.history.length).toBe(start + 1);
        search('londrina');
        await settled('area', '4113700');
        expect(window.history.length).toBe(start + 2);
        search('londrina');
        expect(window.history.length).toBe(start + 2);
        search('santos');
        await settled('m', '3548500');
        expect(window.history.length).toBe(start + 3);
      });

      it('goes back to São Paulo as it was, and forward again', async () => {
        await open('scope=sp&mode=choropleth&type=urban&r=rsu&metric=biogas_m3');
        const before = window.location.search;
        search('parana');
        await settled('crop', 'sugarcane');
        const there = window.location.search;
        const length = window.history.length;
        await travel('back');
        expect(await screen.findByTestId('municipality-layer')).toHaveAttribute('data-biomass-type', 'urban');
        expect(screen.queryByTestId('bbp-layer')).not.toBeInTheDocument();
        expect(window.location.search).toBe(before);
        expect(tabOf()).toBe('potential');
        await travel('forward');
        expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
        expect(window.location.search).toBe(there);
        expect(tabOf()).toBe('monitor');
        // The restore itself added nothing.
        expect(window.history.length).toBe(length);
      });

      it('goes back even when the router has drawn the page with the new address first', async () => {
        // Next listens to the same event, from before the map does, and draws the page before the map hears of it.
        const router = () => flushSync(() => { screen.getByRole('button', { name: 'tab layers' }).click(); });
        window.addEventListener('popstate', router);
        try {
          await open('scope=sp&mode=symbols');
          search('parana');
          await settled('crop', 'sugarcane');
          await travel('back');
          expect(screen.queryByTestId('bbp-layer')).not.toBeInTheDocument();
          expect(linkParams().get('mode')).toBe('symbols');
          await travel('forward');
          expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
        } finally {
          window.removeEventListener('popstate', router);
        }
      });

      it('brings back the crop, its year and the city of a state', async () => {
        await open('scope=pr&crop=soybean&year=2023&area=4113700');
        await settled('year', '2023');
        search('santa catarina');
        await waitFor(() => expect(linkParams().has('area')).toBe(false));
        fireEvent.click(within(screen.getByTestId('panel-monitor')).getAllByRole('radio', { name: /^Milho/ })[0]);
        await waitFor(() => expect(linkParams().get('crop')).toMatch(/^corn/));
        await travel('back');
        await settled('scope', 'pr');
        expect(linkParams().get('crop')).toBe('soybean');
        expect(linkParams().get('year')).toBe('2023');
        expect(linkParams().get('area')).toBe('4113700');
        await waitFor(() => expect(screen.getByTestId('bbp-layer')).toHaveAttribute('data-selected', '4113700'));
      });

      it('goes from one searched city to the one before, in the same state', async () => {
        await open('scope=sp');
        search('santos');
        await settled('m', '3548500');
        search('ribeirao preto');
        await settled('m', '3543402');
        await travel('back');
        await waitFor(() => expect(screen.getByTestId('municipality-highlight')).toHaveAttribute('data-ibge', '3548500'));
        expect(linkParams().get('m')).toBe('3548500');
        await travel('back');
        await waitFor(() => expect(screen.queryByTestId('municipality-highlight')).not.toBeInTheDocument());
        expect(linkParams().has('m')).toBe(false);
      });

      it('reopens the tool with its picks, and the analysis', async () => {
        await open('scope=sp&tool=compare&pair=3548500,3543402');
        search('parana');
        await waitFor(() => expect(linkParams().has('tool')).toBe(false));
        await travel('back');
        expect(await screen.findByTestId('compare-layer')).toHaveAttribute('data-pair', '3548500,3543402');
        expect(linkParams().get('pair')).toBe('3548500,3543402');
        expect(tabOf()).toBe('analyses');
      });

      it('restores the ranking of an entry, with its tab', async () => {
        await open('scope=sp&view=municipalities&by=livestock');
        goTo('Brasil');
        await waitFor(() => expect(linkParams().has('view')).toBe(false));
        await travel('back');
        expect(await screen.findByTestId('municipality-layer')).toBeInTheDocument();
        expect(screen.queryByTestId('bbp-layer')).not.toBeInTheDocument();
        await settled('view', 'municipalities');
        expect(linkParams().get('by')).toBe('livestock');
        expect(tabOf()).toBe('municipalities');
      });

      it('leaves the view alone when only the hash changed', async () => {
        await open('scope=sp&mode=symbols');
        fireEvent.click(screen.getByRole('button', { name: 'tab analyses' }));
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#conteudo`);
        await travel('back');
        expect(tabOf()).toBe('analyses');
        expect(linkParams().get('mode')).toBe('symbols');
      });
    });

    it('greys the crops the state never had, and keeps the ones it has', async () => {
      await open('scope=pr');
      const page = within(screen.getByTestId('panel-monitor'));
      expect(page.getByRole('radio', { name: /^Algodão/ })).toHaveAttribute('aria-disabled', 'true');
      expect(page.getByRole('radio', { name: /^Soja/ })).not.toHaveAttribute('aria-disabled', 'true');
    });

    it('opens a state on the Monitor with the crop the reader had in São Paulo', async () => {
      const panel = await open('scope=sp&crop=soybean&mode=choropleth');
      fireEvent.click(screen.getByRole('button', { name: 'tab analyses' }));
      goTo('Brasil');
      goTo('Paraná');
      await waitFor(() => expect(linkParams().get('scope')).toBe('pr'));
      expect(panel).toHaveAttribute('data-tab', 'monitor');
      expect(linkParams().get('crop')).toBe('soybean');
      expect(linkParams().has('mode')).toBe(false);
      goTo('Brasil');
      goTo('São Paulo');
      // São Paulo comes back as it was left.
      await waitFor(() => expect(linkParams().get('mode')).toBe('choropleth'));
      expect(linkParams().get('crop')).toBe('soybean');
    });

    it('goes from a searched city to its state, and picks it there', async () => {
      await open('scope=sp');
      search('londrina');
      await waitFor(() => expect(linkParams().get('area')).toBe('4113700'));
      expect(linkParams().get('scope')).toBe('pr');
      expect(linkParams().has('m')).toBe(false);
      expect(within(await screen.findByTestId('map-result-card')).getByRole('heading', { name: 'Londrina, PR' })).toBeInTheDocument();
      expect(await screen.findByTestId('bbp-layer')).toHaveAttribute('data-selected', '4113700');
    });

    it('goes from Brasil to São Paulo with the searched city picked', async () => {
      await open('scope=br');
      search('santos');
      await waitFor(() => expect(linkParams().get('m')).toBe('3548500'));
      expect(linkParams().get('scope')).toBe('sp');
      expect(await screen.findByTestId('municipality-highlight')).toHaveAttribute('data-ibge', '3548500');
    });

    it('keeps the picked city on the way to a wider place, and drops it with "Estado inteiro"', async () => {
      await open('scope=pr&area=4113700');
      goTo('Toda a região');
      await waitFor(() => expect(linkParams().get('scope')).toBe('sul'));
      expect(linkParams().get('area')).toBe('4113700');
      goTo('Paraná');
      goTo('Estado inteiro');
      await waitFor(() => expect(linkParams().has('area')).toBe(false));
      expect(linkParams().get('scope')).toBe('pr');
    });

    it('drops the city when the new place does not hold it', async () => {
      await open('scope=pr&area=4113700');
      goTo('Santa Catarina');
      await waitFor(() => expect(linkParams().get('scope')).toBe('sc'));
      expect(linkParams().has('area')).toBe(false);
    });

    it('opens an old link to a municipality of another state there', async () => {
      await open('m=4113700');
      await waitFor(() => expect(linkParams().get('area')).toBe('4113700'));
      expect(linkParams().get('scope')).toBe('pr');
      expect(linkParams().has('m')).toBe(false);
    });

    it('fills Comparar, places the plant, and picks for Parecidos', async () => {
      await open('scope=sp&tool=compare');
      search('santos');
      search('ribeirao preto');
      expect(await screen.findByTestId('compare-layer')).toHaveAttribute('data-pair', '3548500,3543402');
      fireEvent.click(screen.getByRole('button', { name: 'tab project' }));
      search('santos');
      expect((await screen.findByTestId('gather-layer')).dataset.point).toMatch(/^-23\.\d+,-46\.\d+$/);
      fireEvent.click(within(screen.getByTestId('panel-analyses')).getByRole('button', { name: 'Achar parecidos' }));
      search('santos');
      await waitFor(() => expect(linkParams().get('of')).toBe('3548500'));
      expect(linkParams().get('scope')).toBe('sp');
      expect(screen.queryByTestId('map-result-card')).not.toBeInTheDocument();
    });

    it('marks the searched city in Cruzar, and Escape in the empty search lets it go', async () => {
      await open('scope=sp&tool=cross');
      search('santos');
      expect(await screen.findByTestId('municipality-highlight')).toHaveAttribute('data-ibge', '3548500');
      expect(linkParams().get('tool')).toBe('cross');
      expect(linkParams().has('m')).toBe(false);
      fireEvent.keyDown(screen.getByRole('combobox', { name: 'Buscar região, estado ou município' }), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByTestId('municipality-highlight')).not.toBeInTheDocument());
      expect(linkParams().get('tool')).toBe('cross');
    });

    it('closes the phones\' ranking sheet when the Monitor bar takes the map', async () => {
      mockDesktop = false;
      window.history.replaceState(null, '', '/map?scope=sp');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      fireEvent.click(await screen.findByRole('button', { name: 'Municípios' }));
      expect(screen.getByRole('button', { name: 'Fechar o ranking' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
      expect(screen.queryByRole('button', { name: 'Fechar o ranking' })).not.toBeInTheDocument();
    });

    it('on phones, keeps the row for the place where the tools do not work', async () => {
      mockDesktop = false;
      window.history.replaceState(null, '', '/map?scope=pr');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(await screen.findByRole('button', { name: /^Escolher o lugar no mapa/ })).toBeInTheDocument();
      expect(await screen.findByTestId('bbp-layer')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /SP e MG/ })).not.toBeInTheDocument();
    });

    it.each(['the old link', 'the search'])('keeps the city in the link while its state loads, from %s', async (from) => {
      mockPlaceLoading = true;
      if (from === 'the old link') await open('m=4113700');
      else {
        await open('scope=sp');
        search('londrina');
      }
      await waitFor(() => expect(linkParams().get('scope')).toBe('pr'));
      expect(linkParams().get('area')).toBe('4113700');
      expect(linkParams().has('crop')).toBe(false);
    });

    describe.each(['Brasil', 'Rio de Janeiro'])('on phones, from the open ranking to %s', (place) => {
      beforeEach(() => { mockDesktop = false; mockAnalysesEnabled = true; });
      afterEach(() => { mockAnalysesEnabled = false; });
      it('ends the ranking there, and gives São Paulo its analysis back later', async () => {
        window.history.replaceState(null, '', '/map?scope=sp&a=lacuna');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });
        fireEvent.click(await screen.findByRole('button', { name: 'Municípios' }));
        expect(linkParams().get('view')).toBe('municipalities');
        expect(linkParams().has('a')).toBe(false);

        goTo(place);
        if (place === 'Brasil') {
          fireEvent.click(await screen.findByRole('button', { name: 'bbp click' }));
          await waitFor(() => expect(linkParams().get('area')).toBe('MT'));
        }
        const link = window.location.search;
        fireEvent.click(await screen.findByRole('button', { name: 'Mapa' }));
        expect(window.location.search).toBe(link);
        expect(linkParams().has('a')).toBe(false);
        expect(linkParams().has('view')).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'Mapa' }));

        goTo('São Paulo');
        await waitFor(() => expect(linkParams().get('a')).toBe('lacuna'));
        expect(linkParams().has('view')).toBe(false);
        expect(screen.queryByRole('button', { name: 'Fechar o ranking' })).not.toBeInTheDocument();
      });
    });

    it('keeps the ranking open from São Paulo to Minas Gerais, which has one', async () => {
      mockDesktop = false;
      window.history.replaceState(null, '', '/map?scope=sp');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      fireEvent.click(await screen.findByRole('button', { name: 'Municípios' }));
      goTo('Minas Gerais');
      expect(await screen.findByRole('button', { name: 'Fechar o ranking' })).toBeInTheDocument();
      expect(linkParams().get('scope')).toBe('mg');
    });

    it.each([
      ['Dividir por', () => fireEvent.click(within(screen.getByRole('group', { name: 'Dividir por' })).getByRole('button', { name: 'Estado' }))],
      ['the preliminary years', () => fireEvent.click(screen.getByRole('switch', { name: /preliminar/ }))],
    ])('stops playing the years in Brasil for good when the reader changes %s', async (_what, change) => {
      mockCropYears = true;
      await open('scope=br&crop=soybean');
      fireEvent.click(await screen.findByRole('button', { name: 'Ver os anos' }));
      expect(screen.queryByRole('button', { name: 'Ver os anos' })).not.toBeInTheDocument();
      change();
      expect(await screen.findByRole('button', { name: 'Ver os anos' })).toBeInTheDocument();
      if (_what === 'Dividir por') fireEvent.click(within(screen.getByRole('group', { name: 'Dividir por' })).getByRole('button', { name: 'Município' }));
      expect(screen.getByRole('button', { name: 'Ver os anos' })).toBeInTheDocument();
    });

    it('leaves the tool for a city of another state', async () => {
      await open('scope=sp&tool=compare');
      search('londrina');
      await waitFor(() => expect(linkParams().get('scope')).toBe('pr'));
      expect(linkParams().has('tool')).toBe(false);
      expect(screen.queryByTestId('compare-layer')).not.toBeInTheDocument();
    });

    it('draws a layer only where the place is', async () => {
      await open('scope=pr');
      fireEvent.click(screen.getByTestId('layer-toggle-biogas_plant'));
      expect(await screen.findByTestId('infrastructure-layer-biogas_plant')).toHaveAttribute('data-uf', 'PR');
      fireEvent.click(screen.getByTestId('layer-toggle-gas_pipeline_transport'));
      expect(await screen.findByTestId('infrastructure-layer-gas_pipeline_transport')).toHaveAttribute('data-within', 'PR');
      expect(screen.getByTestId('layer-toggle-highway_federal')).toBeDisabled();
      goTo('Toda a região');
      await waitFor(() => expect(screen.getByTestId('infrastructure-layer-biogas_plant').dataset.within?.split(',').sort()).toEqual(['PR', 'RS', 'SC']));
    });

    it('offers the state clicked in Brasil as a place to open', async () => {
      await open('scope=br&level=uf');
      fireEvent.click(await screen.findByRole('button', { name: 'bbp click' }));
      fireEvent.click(within(await screen.findByTestId('map-result-card')).getByRole('button', { name: 'Ver este estado' }));
      await waitFor(() => expect(linkParams().get('scope')).toBe('mt'));
      expect(linkParams().has('area')).toBe(false);
    });

    it('greys the crops in the phones\' Mapa sheet, with no levels to choose', async () => {
      mockDesktop = false;
      window.history.replaceState(null, '', '/map?scope=pr');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      fireEvent.click(await screen.findByRole('button', { name: /^Mapa$/ }));
      const crops = await screen.findByLabelText('Cultura');
      expect(within(crops).getByRole('option', { name: /^Algodão/ })).toBeDisabled();
      expect(screen.queryByRole('group', { name: 'Nível' })).not.toBeInTheDocument();
    });

    it('opens the place sheet with "/" on phones', async () => {
      mockDesktop = false;
      window.history.replaceState(null, '', '/map?scope=pr');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      await screen.findByTestId('bbp-layer');
      fireEvent.keyDown(window, { key: '/' });
      expect(await screen.findByRole('dialog', { name: 'Lugar do mapa' })).toBeInTheDocument();
    });
  });

  describe('Docked panel and result card (md and up)', () => {
    beforeEach(() => {
      mockDesktop = true;
      mockToolAccess = 'allowed';
      window.history.replaceState(null, '', '/map?scope=sp');
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([createMunicipalityFeature({ name: 'Santos', ibge_code: '3548500' })]),
        loading: false,
        error: null,
      });
    });
    const open = async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      return screen.findByTestId('desktop-left-panel');
    };

    it('wires the real panel: tabs, a Potencial choice, and a layer that then shows in Fontes', async () => {
      mockRealPanel = true;
      mockCatalog = sourceCatalog;
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      const tab = async (name: string) => fireEvent.click(await screen.findByRole('tab', { name }));
      const page = () => within(screen.getByRole('tabpanel'));

      fireEvent.click(within(await screen.findByRole('group', { name: 'Origem' })).getByRole('button', { name: 'Pecuária' }));
      expect(await screen.findByTestId('municipality-layer')).toHaveAttribute('data-biomass-type', 'livestock');

      await tab('Fontes');
      expect(within(page().getByRole('list', { name: 'No mapa agora' })).queryByText(/MapBiomas 10\.1/)).not.toBeInTheDocument();
      await tab('Camadas');
      fireEvent.click(page().getByRole('switch', { name: /Usinas de biogás/ }));
      expect(await screen.findByTestId('infrastructure-layer-biogas_plant')).toBeInTheDocument();
      await tab('Fontes');
      expect(within(page().getByRole('list', { name: 'No mapa agora' })).getByText(/MapBiomas 10\.1/)).toBeInTheDocument();
    });

    it('floats the legend over the map, beside the panel, never in it', async () => {
      const panel = await open();
      const box = screen.getByTestId('map-legend-box');
      expect(within(box).getByTestId('map-legend')).toBeInTheDocument();
      expect(panel.contains(box)).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: 'fold panel' }));
      expect(within(screen.getByTestId('map-legend-box')).getByTestId('map-legend')).toBeInTheDocument();
    });

    it('keeps picked places clear of the open legend, and gives the room back when it is minimised', async () => {
      const panel = await open();
      const area = document.querySelector('.map-area') as HTMLElement;
      // The panel has its own space, so only the legend covers the map's left.
      expect(area.contains(panel)).toBe(false);
      expect(area.style.getPropertyValue('--map-left-clear')).toBe('236px');
      fireEvent.click(screen.getByRole('button', { name: 'Recolher legenda' }));
      expect(screen.queryByTestId('map-legend')).not.toBeInTheDocument();
      expect(area.style.getPropertyValue('--map-left-clear')).toBe('0px');
    });

    it('opens the card on a click, one of the card or a tool at a time, and Escape closes it', async () => {
      await open();
      fireEvent.click(await screen.findByRole('button', { name: 'municipality click' }));
      expect(within(await screen.findByTestId('map-result-card')).getByRole('heading', { name: 'Santos, SP' })).toBeInTheDocument();

      fireEvent.click(within(screen.getByTestId('panel-analyses')).getByRole('button', { name: 'Comparar dois' }));
      await waitFor(() => expect(screen.queryByTestId('map-result-card')).not.toBeInTheDocument());
      expect(window.location.search).toContain('tool=compare');

      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(window.location.search).not.toContain('tool='));
      fireEvent.click(await screen.findByRole('button', { name: 'municipality click' }));
      expect(await screen.findByTestId('map-result-card')).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByTestId('map-result-card')).not.toBeInTheDocument());
    });
  });

  describe('Keyboard', () => {
    beforeEach(() => {
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([createMunicipalityFeature()]),
        loading: false,
        error: null,
      });
    });

    it('opens no tool on Ctrl+C or a plain C', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      await screen.findByRole('button', { name: 'Ferramentas' });

      fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'c' });
      fireEvent.keyDown(window, { key: 'C' });

      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      expect(window.location.search).not.toContain('tool=');
    });

    it.each([['SP', false], ['Brasil', true]])('puts "/" in the map\'s own search, but not while typing (%s)', async (_scope, brazil) => {
      mockMonitorEnabled = brazil;
      mockDesktop = true;
      if (brazil) window.history.replaceState(null, '', '/map?scope=br');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      const search = await screen.findByRole('combobox', { name: 'Buscar região, estado ou município' });
      expect(fireEvent.keyDown(document.body, { key: '/', ctrlKey: true })).toBe(true);
      expect(search).not.toHaveFocus();
      // Prevented: the slash is not typed into the box.
      expect(fireEvent.keyDown(document.body, { key: '/' })).toBe(false);
      expect(search).toHaveFocus();
      expect(fireEvent.keyDown(search, { key: '/' })).toBe(true);
      mockDesktop = false;
    });
  });

  describe('Land around', () => {
    const landResult = {
      analysis_id: 'a',
      request: { latitude: -21.18, longitude: -47.81, radius_km: 20 },
      results: {
        buffer_geometry: null,
        municipalities: [{ name: 'Ribeirão Preto', distance_km: 1 }],
        land_use: {
          total_area_km2: 700,
          by_class: { '20': { class_id: 20, name: 'Cana-de-açúcar', color: '#db7093', category: 'agricultural', pixel_count: 1, area_km2: 628.3, percent: 90 } },
          dominant_class: 'Cana-de-açúcar',
          agricultural_percent: 90,
        },
        infrastructure: [],
      },
      summary: { total_area_km2: 1256.6, total_municipalities: 1, total_population: 0, total_biogas_m3_year: 0, energy_potential_mwh_year: 0, radius_recommendation: 'optimal' },
      metadata: { analysis_timestamp: '', processing_time_ms: 1 },
    };

    beforeEach(() => {
      mockToolAccess = 'allowed';
      mockAnalyzeProximity.mockResolvedValue(landResult);
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([createMunicipalityFeature()]),
        loading: false,
        error: null,
      });
    });

    // The Tools menu, closed and with no tool open.
    const menu = () => screen.getByRole('button', { name: 'Ferramentas' });
    const openLandAround = async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Ferramentas' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Solo em volta' }));
    };

    it('turns on from the top row, keeps itself in the URL, and a click measures the land there', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      await openLandAround();

      expect(await screen.findByRole('complementary', { name: 'Solo em volta' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ferramentas: Solo em volta' })).toBeInTheDocument();
      expect(window.location.search).toContain('tool=land');

      fireEvent.click(await screen.findByRole('button', { name: 'map click' }));
      expect(await screen.findByText('50% de lavouras')).toBeInTheDocument();
      expect(screen.getByTestId('land-around-layer')).toHaveAttribute('data-point', '-21.18,-47.81');
      expect(mockAnalyzeProximity).toHaveBeenCalledWith(expect.objectContaining({ latitude: -21.18, longitude: -47.81, radius_km: 20 }));
      expect(window.location.search).toContain('lat=-21.1800');
      expect(window.location.search).toContain('radius=20');
    });

    it('opens a shared link at its point and radius', async () => {
      window.history.replaceState(null, '', '/map?tool=land&lat=-21.18&lng=-47.81&radius=50');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await waitFor(() => expect(mockAnalyzeProximity).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: -21.18, longitude: -47.81, radius_km: 50 }),
      ));
      expect(await screen.findByRole('button', { name: '50 km', pressed: true })).toBeInTheDocument();
      expect(screen.getByTestId('land-around-layer')).toHaveAttribute('data-radius', '50');
    });

    it('asks a signed-out visitor to sign in, and their clicks draw nothing', async () => {
      mockToolAccess = 'sign_in';
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      await openLandAround();

      expect(await screen.findByText('Entre para usar o Solo em volta')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'map click' }));
      expect(screen.getByTestId('land-around-layer')).toHaveAttribute('data-point', '');
      expect(mockAnalyzeProximity).not.toHaveBeenCalled();
    });

    it('hides the municipality shapes while it is on, so clicks reach the map, and brings them back', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(await screen.findByTestId('municipality-layer')).toBeInTheDocument();

      await openLandAround();
      await waitFor(() => expect(screen.queryByTestId('municipality-layer')).not.toBeInTheDocument());

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(await screen.findByTestId('municipality-layer')).toBeInTheDocument();
    });

    it('closes on Escape and leaves the URL as it was', async () => {
      window.history.replaceState(null, '', '/map?tool=land&lat=-21.18&lng=-47.81&radius=20');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(await screen.findByRole('complementary', { name: 'Solo em volta' })).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Solo em volta' })).not.toBeInTheDocument());
      expect(window.location.search).not.toMatch(/tool|lat|lng|radius/);
      expect(menu()).toBeInTheDocument();
    });

    it('tells a visitor waiting for approval, and their clicks draw nothing', async () => {
      mockToolAccess = 'pending';
      window.history.replaceState(null, '', '/map?tool=land');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByText('Seu pedido de acesso está em análise')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'map click' }));
      expect(screen.getByTestId('land-around-layer')).toHaveAttribute('data-point', '');
      expect(mockAnalyzeProximity).not.toHaveBeenCalled();
    });
  });

  describe('Tools menu', () => {
    beforeEach(() => {
      mockToolAccess = 'allowed';
      mockUseGeospatialData.mockReturnValue({
        data: createMunicipalityCollection([createMunicipalityFeature()]),
        loading: false,
        error: null,
      });
    });

    it.each([false, true])('offers the tools that are built (analyses on: %s)', async (analyses) => {
      mockAnalysesEnabled = analyses;
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      fireEvent.click(await screen.findByRole('button', { name: 'Ferramentas' }));

      const list = await screen.findByRole('group', { name: 'Ferramentas do mapa' });
      const items = Array.from(list.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
      // The tools are for approved accounts, so the switch that keeps the
      // analyses off the public map offers them all either way.
      expect(items).toEqual(
        ['Solo em volta', 'Comparar dois', 'Cruzar dados', 'Reunir biomassa', 'Achar parecidos', 'Alcance do caminhão'],
      );
    });

    it('opens Gather from a shared link, at its radius', async () => {
      mockAnalysesEnabled = true;
      window.history.replaceState(null, '', '/map?tool=gather&lat=-21.1800&lng=-47.8100&radius=25');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByRole('complementary', { name: 'Reunir resíduos num raio' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ferramentas: Reunir biomassa' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '25 km' })).toHaveAttribute('aria-pressed', 'true');
      expect(new URLSearchParams(window.location.search).get('radius')).toBe('25');
      expect(screen.getByTestId('gather-layer')).toHaveAttribute('data-point', '-21.18,-47.81');

      // A click moves the plant, and the link follows.
      fireEvent.click(screen.getByRole('button', { name: 'gather click' }));
      expect(screen.getByTestId('gather-layer')).toHaveAttribute('data-point', '-22.9,-47.06');
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('lat')).toBe('-22.9000'));
      mockAnalysesEnabled = false;
    });

    it('opens Find similar from a shared link, and a click picks another municipality', async () => {
      mockAnalysesEnabled = true;
      window.history.replaceState(null, '', '/map?tool=similar&of=3550308&within=both');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByRole('complementary', { name: 'Municípios mais parecidos com o escolhido' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ferramentas: Achar parecidos' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Os dois estados' })).toHaveAttribute('aria-pressed', 'true');
      // The land cover is fetched for an approved account, and the window waits for it.
      expect(mockUseLandCover).toHaveBeenLastCalledWith(true);
      expect(screen.getByText('Carregando o uso do solo.')).toBeInTheDocument();
      expect(screen.getByTestId('similar-layer')).toHaveAttribute('data-interactive', 'true');

      fireEvent.click(screen.getByRole('button', { name: 'similar click' }));
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('of')).toBe('3543402'));
      expect(new URLSearchParams(window.location.search).get('within')).toBe('both');
      mockAnalysesEnabled = false;
    });

    it('opens Truck reach from a shared link, and a click or a limit keeps the link', async () => {
      mockAnalysesEnabled = true;
      window.history.replaceState(null, '', '/map?tool=truck&site=ITB_SP_0005&t=90');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByRole('complementary', { name: 'Até onde um caminhão chega a partir do local escolhido' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ferramentas: Alcance do caminhão' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Usina São Martinho' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '90 min' })).toHaveAttribute('aria-pressed', 'true');
      // The routes are fetched for an approved account, and the window waits for them.
      expect(mockUseTruckReach).toHaveBeenLastCalledWith('ITB_SP_0005', true);
      expect(screen.getByText('Carregando as rotas.')).toBeInTheDocument();
      expect(screen.getByTestId('truck-layer')).toHaveAttribute('data-sites', '2');
      expect(screen.getByTestId('truck-layer')).toHaveAttribute('data-selected', 'ITB_SP_0005');

      fireEvent.click(screen.getByRole('button', { name: 'truck click' }));
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('site')).toBe('ITB_SP_0006'));
      fireEvent.click(screen.getByRole('button', { name: '30 min' }));
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('t')).toBe('30'));
      expect(mockUseTruckReach).toHaveBeenLastCalledWith('ITB_SP_0006', true);
      mockAnalysesEnabled = false;
    });

    it('opens Compare from a shared link with the analyses off, keeping the pair', async () => {
      window.history.replaceState(null, '', '/map?tool=compare&pair=3509502,3550308&scope=35');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByRole('complementary', { name: 'Comparar dois municípios' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ferramentas: Comparar dois' })).toBeInTheDocument();
      expect(new URLSearchParams(window.location.search).get('pair')).toBe('3509502,3550308');

      // A third pick replaces B.
      fireEvent.click(screen.getByRole('button', { name: 'compare click' }));
      expect(screen.getByTestId('compare-layer')).toHaveAttribute('data-pair', '3509502,3543402');
      await waitFor(() => expect(new URLSearchParams(window.location.search).get('pair')).toBe('3509502,3543402'));
    });

    it('opens Cruzar from a link with the flag off and paints its analysis for an approved account', async () => {
      mockDesktop = true;
      window.history.replaceState(null, '', '/map?tool=cross&a=codigestao');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByRole('complementary', { name: 'Cruzar dois dados no mapa' })).toBeInTheDocument();
      const crossing = within(screen.getByRole('complementary', { name: 'Cruzar dois dados no mapa' }));
      expect(crossing.getByRole('button', { name: /Misturar resíduos.*Trocar/ })).toBeInTheDocument();
      expect(window.location.search).toContain('a=codigestao');
      expect(screen.getByTestId('desktop-left-panel')).toHaveAttribute('data-active-analysis', 'codigestao');
      // The reading sits in the window, not in the map corner too.
      expect(screen.getAllByRole('heading', { name: 'Onde resíduo agrícola e pecuário se encontram?' })).toHaveLength(1);

      // A click marks the municipality's cell instead of opening the profile.
      fireEvent.click(screen.getByRole('button', { name: 'municipality click' }));
      expect(await screen.findByText(/^São Paulo (está na célula marcada|não tem os dois dados)/)).toBeInTheDocument();
      expect(window.location.search).not.toMatch(/(^|[?&])m=/);
      // The map outlines the pick; a click leaves the view where it is.
      const outline = screen.getByTestId('municipality-highlight');
      expect(outline).toHaveAttribute('data-ibge', '3550308');
      expect(outline).toHaveAttribute('data-fit', '0');

      // Switching to the gap reads plants, a signed-in endpoint. The choices
      // are folded under the chosen one; Trocar opens them.
      fireEvent.click(screen.getByRole('button', { name: /Misturar resíduos.*Trocar/ }));
      fireEvent.click(crossing.getByRole('button', { name: /Falta usina onde/ }));
      await waitFor(() => expect(mockUseSitingIndicators).toHaveBeenCalledWith(true));
      expect(window.location.search).toContain('a=lacuna');

      // Closing the tool ends the analysis.
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(window.location.search).not.toMatch(/tool=|(^|[?&])a=/));
    });

    it.each(['sign_in', 'pending'] as const)('asks for no truck site without an approved account (%s)', async (access) => {
      mockToolAccess = access;
      window.history.replaceState(null, '', '/map?tool=truck');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByTestId('truck-layer')).toHaveAttribute('data-sites', '0');
      expect(mockUseTruckSites).not.toHaveBeenCalledWith(true);
    });

    it('asks a signed-out visitor to sign in to Cruzar and paints nothing', async () => {
      mockDesktop = true;
      mockToolAccess = 'sign_in';
      window.history.replaceState(null, '', '/map?tool=cross&a=lacuna');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      expect(await screen.findByText('Entre para cruzar dados')).toBeInTheDocument();
      const next = new URL(screen.getByRole('link', { name: 'Entrar' }).getAttribute('href') ?? '', 'http://x').searchParams.get('next') ?? '';
      expect(next).toContain('tool=cross');
      expect(next).toContain('a=lacuna');
      // The question keeps its row in the panel; the window offers none.
      expect(within(screen.getByRole('complementary', { name: 'Cruzar dois dados no mapa' })).queryByRole('button', { name: /Falta usina onde/ })).not.toBeInTheDocument();
      expect(mockUseSitingIndicators).not.toHaveBeenCalledWith(true);
      expect(screen.getByTestId('desktop-left-panel')).toHaveAttribute('data-active-analysis', '');
    });

    describe('registry analyses (?a=r:<id>)', () => {
      // Made up: the repository is public.
      const demoMeta = {
        id: 'demo_xy',
        title: { pt: 'Demo XY', en: 'Demo XY (en)' },
        question: { pt: 'Onde X e Y se encontram?', en: 'Where do X and Y meet?' },
        source: null,
        x_label: { pt: 'Eixo X', en: 'X axis' },
        y_label: { pt: 'Eixo Y', en: 'Y axis' },
        answer_cell: 8,
        layers: ['biogas_plant'],
        uf_prefixes: ['35'],
      };
      const demoDetail = {
        id: 'demo_xy',
        cells: { '3550308': 8 },
        breaks: { '35': { x: [10, 20], y: [3, 7] } },
        counts: { '35': [0, 0, 0, 0, 0, 0, 0, 0, 1] },
        no_data: { '35': 0 },
      };
      const unavailable = 'Esta análise não está disponível para esta conta.';

      it('draws a registry analysis the API serves, with the flag off, and turns its layers on', async () => {
        mockDesktop = true;
        mockUseRegistryAnalyses.mockImplementation(() => ({ data: [demoMeta], isError: false, isSuccess: true }));
        mockUseRegistryAnalysis.mockImplementation((id) => (
          id === 'demo_xy' ? { data: demoDetail, isError: false, isSuccess: true } : { data: undefined, isError: false, isSuccess: false }
        ));
        window.history.replaceState(null, '', '/map?tool=cross&a=r:demo_xy');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        expect(await screen.findByRole('heading', { name: 'Onde X e Y se encontram?' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Demo XY.*Trocar/ })).toBeInTheDocument();
        expect(screen.getByTestId('desktop-left-panel')).toHaveAttribute('data-active-analysis', 'r:demo_xy');
        expect(screen.getByRole('region', { name: 'Demo XY' })).toHaveTextContent('1 municípios na célula em destaque');
        await waitFor(() => expect(screen.getByTestId('layer-toggle-biogas_plant')).toHaveTextContent(': ON'));
        expect(window.location.search).toContain('a=r%3Ademo_xy');
        expect(screen.queryByText(unavailable)).not.toBeInTheDocument();

        // Closing the tool ends it and takes its layer away again.
        fireEvent.keyDown(window, { key: 'Escape' });
        await waitFor(() => expect(screen.getByTestId('layer-toggle-biogas_plant')).toHaveTextContent(': OFF'));
        expect(window.location.search).not.toMatch(/(^|[?&])a=/);
      });

      it('a shared ?a=r:<id> the API hides opens the map with no analysis and says so', async () => {
        mockDesktop = true;
        mockUseRegistryAnalyses.mockImplementation(() => ({ data: [], isError: false, isSuccess: true }));
        mockUseRegistryAnalysis.mockImplementation((id) => (
          id === 'hidden_one' ? { data: null, isError: false, isSuccess: true } : { data: undefined, isError: false, isSuccess: false }
        ));
        window.history.replaceState(null, '', '/map?a=r:hidden_one&scope=35');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        expect(await screen.findByText(unavailable)).toBeInTheDocument();
        expect(screen.getByRole('complementary', { name: 'Cruzar dois dados no mapa' })).toBeInTheDocument();
        expect(screen.getByTestId('desktop-left-panel')).toHaveAttribute('data-active-analysis', '');
        await waitFor(() => expect(window.location.search).not.toMatch(/(^|[?&])a=/));
        expect(window.location.search).toContain('scope=35');
      });

      it('a signed-out visitor whose link the API hides still gets a login that brings the analysis back', async () => {
        mockToolAccess = 'sign_in';
        mockUseRegistryAnalyses.mockImplementation(() => ({ data: [], isError: false, isSuccess: true }));
        mockUseRegistryAnalysis.mockImplementation((id) => (
          id === 'hidden_one' ? { data: null, isError: false, isSuccess: true } : { data: undefined, isError: false, isSuccess: false }
        ));
        window.history.replaceState(null, '', '/map?a=r:hidden_one&scope=35');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        expect(await screen.findByText(unavailable)).toBeInTheDocument();
        await waitFor(() => expect(window.location.search).not.toMatch(/(^|[?&])a=/));
        for (const name of ['Entrar', 'Mais análises com login']) {
          const href = screen.getByRole('link', { name }).getAttribute('href') ?? '';
          expect(new URL(href, 'http://x').searchParams.get('next')).toContain('a=r%3Ahidden_one');
        }
      });

      it('a malformed ref is not carried through the login', async () => {
        mockToolAccess = 'sign_in';
        window.history.replaceState(null, '', '/map?a=r:Bad-Id');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        expect(await screen.findByText(unavailable)).toBeInTheDocument();
        const href = screen.getByRole('link', { name: 'Entrar' }).getAttribute('href') ?? '';
        expect(decodeURIComponent(href)).not.toContain('a=');
      });

      it('a malformed ?a=r:Bad-Id says exactly the same', async () => {
        mockDesktop = true;
        window.history.replaceState(null, '', '/map?a=r:Bad-Id&scope=35');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });

        expect(await screen.findByText(unavailable)).toBeInTheDocument();
        expect(screen.getByTestId('desktop-left-panel')).toHaveAttribute('data-active-analysis', '');
        expect(mockUseRegistryAnalysis).not.toHaveBeenCalledWith(expect.anything(), true);
        await waitFor(() => expect(window.location.search).not.toMatch(/(^|[?&])a=/));
        expect(window.location.search).toContain('scope=35');
      });
    });

    it('opens nothing for a link to a tool not on offer, and drops it from the URL', async () => {
      window.history.replaceState(null, '', '/map?tool=ruler&pair=3509502,3550308&scope=35');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      await screen.findByRole('button', { name: 'Ferramentas' });
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      await waitFor(() => expect(window.location.search).not.toMatch(/tool|pair/));
      expect(window.location.search).toContain('scope=35');
    });

    it('sends a municipality click to the profile with no tool open, and opening a tool closes the profile', async () => {
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });

      fireEvent.click(await screen.findByRole('button', { name: 'municipality click' }));
      await waitFor(() => expect(window.location.search).toMatch(/(^|[?&])m=/));

      fireEvent.click(screen.getByRole('button', { name: 'Ferramentas' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Solo em volta' }));
      await waitFor(() => expect(window.location.search).not.toMatch(/(^|[?&])m=/));
      expect(window.location.search).toContain('tool=land');
      // The shapes step aside, so no click can reach the profile while the tool is open.
      expect(screen.queryByRole('button', { name: 'municipality click' })).not.toBeInTheDocument();
    });
  });

  // ── Municípios and Projeto (docked panel, md up) ─────────────────────────
  describe('Municípios and Projeto', () => {
    const served = (cane: number, cattle: number, rsu: number) => ({
      ch4_cp2b_n4_m3_year: cane + cattle + rsu,
      ch4_cp2b_n4_sugarcane_m3_year: cane,
      ch4_cp2b_n4_cattle_m3_year: cattle,
      ch4_cp2b_n4_rsu_m3_year: rsu,
    }) as unknown as Partial<MunicipalityProperties>;
    const square = (lng: number, lat: number) => ({
      type: 'Polygon' as const,
      coordinates: [[[lng, lat], [lng + 0.2, lat], [lng + 0.2, lat - 0.2], [lng, lat - 0.2], [lng, lat]]],
    });
    const campinas = { ...createMunicipalityFeature({ ibge_code: '3509502', name: 'Campinas', ...served(20e6, 5e6, 60e6) }), geometry: square(-47.16, -22.8) } as MunicipalityFeature;
    const ribeirao = { ...createMunicipalityFeature({ ibge_code: '3543402', name: 'Ribeirão Preto', ...served(90e6, 1e6, 9e6) }), geometry: square(-47.9, -21.1) } as MunicipalityFeature;
    const open = async (search: string) => {
      window.history.replaceState(null, '', `/map${search}`);
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      return screen.findByTestId('desktop-left-panel');
    };
    const tab = (name: string) => fireEvent.click(screen.getByRole('button', { name: `tab ${name}` }));
    const param = (name: string) => new URLSearchParams(window.location.search).get(name);
    const layer = () => screen.getByTestId('municipality-layer');

    beforeEach(() => {
      mockDesktop = true;
      mockToolAccess = 'allowed';
      mockUseGeospatialData.mockReturnValue({ data: createMunicipalityCollection([campinas, ribeirao]), loading: false, error: null });
    });
    afterEach(() => { mockDesktop = false; mockToolAccess = 'allowed'; });

    it('ranks what the map paints, and gives back the reader’s own map after', async () => {
      const panel = await open('?mode=symbols');
      expect(await screen.findByTestId('symbol-layer')).toBeInTheDocument();
      tab('municipalities');
      expect(within(screen.getByTestId('panel-ranking')).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
        expect.stringContaining('Ribeirão Preto'), expect.stringContaining('Campinas'),
      ]);
      expect(screen.queryByTestId('symbol-layer')).not.toBeInTheDocument();
      fireEvent.click(within(panel).getByRole('button', { name: 'Urbano' }));
      expect(layer()).toHaveAttribute('data-biomass-type', 'urban');
      expect(within(screen.getByTestId('panel-ranking')).getAllByRole('listitem')[0]).toHaveTextContent('Campinas');
      await waitFor(() => expect(param('by')).toBe('urban'));
      expect(param('view')).toBe('municipalities');
      // Camadas is looked at over the ranking; Potencial takes the map back.
      tab('layers');
      expect(layer()).toHaveAttribute('data-biomass-type', 'urban');
      tab('potential');
      expect(await screen.findByTestId('symbol-layer')).toBeInTheDocument();
      await waitFor(() => expect(param('view')).toBeNull());
      expect(param('mode')).toBe('symbols');
    });

    describe('Urbano on Biomassa', () => {
      const urban = { rsu_biomass_tons_year: 7, urban_biomass_tons_year: 7, total_biomass_tons_year: 20 } as Partial<MunicipalityProperties>;
      const mineira = createMunicipalityFeature({ ibge_code: '3106200', name: 'Belo Horizonte', ...urban });
      const paulista = createMunicipalityFeature({ ibge_code: '3509502', name: 'Campinas', ...served(20e6, 5e6, 60e6), ...urban });
      beforeEach(() => {
        mockRealPanel = true;
        mockUseGeospatialData.mockReturnValue({ data: createMunicipalityCollection([paulista, mineira]), loading: false, error: null });
      });
      afterEach(() => { mockRealPanel = false; });

      it.each(['sp', 'mg'])('stays on Biomassa, with the four metrics and a total (%s)', async (scope) => {
        window.history.replaceState(null, '', `/map?scope=${scope}`);
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });
        const metrics = within(await screen.findByRole('group', { name: 'Mostrar' }));
        fireEvent.click(within(screen.getByRole('group', { name: 'Origem' })).getByRole('button', { name: 'Urbano' }));
        expect(param('type')).toBe('urban');
        // Biomassa is the link's default, so it is not written.
        expect(param('metric')).toBeNull();
        expect(metrics.getAllByRole('button')).toHaveLength(4);
        expect(metrics.getByRole('button', { name: 'Biomassa' })).toHaveAttribute('aria-pressed', 'true');
        await waitFor(() => expect(screen.getByTestId('map-legend')).toHaveAttribute('data-metric', 'biomass_tons'));
        expect(screen.getByTestId('map-legend')).toHaveAttribute('data-empty', 'false');
      });

      it('says there is no biomethane in Minas Gerais in the legend too', async () => {
        window.history.replaceState(null, '', '/map?scope=mg&metric=biomethane_m3');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });
        await waitFor(() => expect(screen.getByTestId('map-legend')).toHaveAttribute('data-empty', 'true'));
      });

      it('still opens an old methane link', async () => {
        window.history.replaceState(null, '', '/map?scope=sp&type=urban&r=rsu&metric=methane_m3');
        render(<MapComponent />);
        act(() => { jest.advanceTimersByTime(1500); });
        expect(within(await screen.findByRole('group', { name: 'Mostrar' })).getAllByRole('button')).toHaveLength(5);
        expect(screen.getByTestId('map-legend')).toHaveAttribute('data-metric', 'methane_m3');
      });
    });

    it('opens from a link, a row opens the card, and comparing keeps the map', async () => {
      await open('?view=municipalities&by=livestock');
      expect(screen.getByTestId('desktop-left-panel')).toHaveAttribute('data-tab', 'municipalities');
      expect(layer()).toHaveAttribute('data-biomass-type', 'livestock');
      fireEvent.click(within(screen.getByTestId('panel-ranking')).getByRole('button', { name: /Campinas/ }));
      const card = within(await screen.findByTestId('municipality-card'));
      expect(card.getByText('2º de 2')).toBeInTheDocument();
      expect(screen.getByTestId('municipality-highlight')).toHaveAttribute('data-ibge', '3509502');

      fireEvent.click(card.getByRole('button', { name: 'Comparar' }));
      expect(await screen.findByTestId('compare-layer')).toHaveAttribute('data-outlined', 'true');
      expect(layer()).toHaveAttribute('data-biomass-type', 'livestock');
      expect(screen.queryByTestId('municipality-card')).not.toBeInTheDocument();
      fireEvent.click(within(screen.getByTestId('panel-ranking')).getByRole('button', { name: /Ribeirão/ }));
      expect(within(screen.getByTestId('compare-card')).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Campinas', 'Ribeirão Preto']);
      expect(param('pair')).toBe('3509502,3543402');
      fireEvent.click(screen.getByRole('button', { name: 'Fechar a comparação' }));
      expect(await screen.findByTestId('municipality-card')).toHaveTextContent('Campinas');
      expect(param('tool')).toBeNull();
    });

    it('asks for sign-in to compare, as the tool does', async () => {
      mockToolAccess = 'sign_in';
      await open('?view=municipalities');
      fireEvent.click(within(screen.getByTestId('panel-ranking')).getByRole('button', { name: /Campinas/ }));
      fireEvent.click(within(await screen.findByTestId('municipality-card')).getByRole('button', { name: 'Comparar' }));
      expect(screen.getByTestId('compare-card')).toHaveTextContent('Entre para comparar municípios');
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it('puts a plant in the picked place, and its choices change the answer and the link', async () => {
      await open('?view=municipalities');
      fireEvent.click(within(screen.getByTestId('panel-ranking')).getByRole('button', { name: /Campinas/ }));
      fireEvent.click(within(await screen.findByTestId('municipality-card')).getByRole('button', { name: 'Criar projeto aqui' }));
      expect(screen.getByTestId('desktop-left-panel')).toHaveAttribute('data-tab', 'project');
      const card = () => within(screen.getByTestId('project-card'));
      expect(card().getByRole('heading', { name: 'Usina em Campinas' })).toBeInTheDocument();
      expect(card().getByText('1 município paulista a até 50 km')).toBeInTheDocument();
      expect(await screen.findByTestId('gather-layer')).toHaveAttribute('data-outlined', 'true');
      const before = card().getByText(/MW/).textContent;
      fireEvent.click(within(screen.getByTestId('panel-project')).getByRole('checkbox', { name: 'Pecuária' }));
      fireEvent.click(within(screen.getByTestId('panel-project')).getByRole('button', { name: '25%' }));
      expect(card().getByText(/MW/).textContent).not.toBe(before);
      expect(card().queryByText('Pecuária')).not.toBeInTheDocument();
      expect(param('use')).toBe('agricultural,urban');
      expect(param('take')).toBe('25');
      expect(param('hub')).toBe('3509502');
      // Only the place and an activity go to the calculator.
      expect(card().getByRole('link', { name: 'Simular na calculadora' }).getAttribute('href')).toMatch(/^\/calculator\?m=3509502(&a=[a-z]+)?$/);
      fireEvent.click(card().getByRole('button', { name: 'Tirar a usina do mapa' }));
      expect(screen.queryByTestId('project-card')).not.toBeInTheDocument();
      expect(screen.getByText('Clique no mapa para pôr a usina')).toBeInTheDocument();
    });

    it('opens Projeto from a Reunir link and from Análises, and leaves it with the tab', async () => {
      const panel = await open('?tool=gather&lat=-22.9&lng=-47.06&radius=25&use=urban&take=50');
      expect(panel).toHaveAttribute('data-tab', 'project');
      expect(screen.getByRole('checkbox', { name: 'Agrícola' })).not.toBeChecked();
      expect(screen.queryByRole('complementary', { name: 'Reunir resíduos num raio' })).not.toBeInTheDocument();
      tab('potential');
      expect(screen.queryByTestId('gather-layer')).not.toBeInTheDocument();
      expect(param('tool')).toBeNull();
      fireEvent.click(within(screen.getByTestId('panel-analyses')).getByRole('button', { name: 'Reunir biomassa' }));
      expect(panel).toHaveAttribute('data-tab', 'project');
      expect(await screen.findByTestId('gather-layer')).toBeInTheDocument();
    });

    it('asks for the pipelines for a plant where the state has no biomethane', async () => {
      const mineira = { ...createMunicipalityFeature({ ibge_code: '3144102', name: 'Muzambinho', ch4_cp2b_n4_m3_year: null } as never), geometry: square(-46.6, -21.3) } as MunicipalityFeature;
      mockUseGeospatialData.mockReturnValue({ data: createMunicipalityCollection([campinas, mineira]), loading: false, error: null });
      mockUseSitingIndicators.mockClear();
      await open('?scope=mg&tool=gather&hub=3144102');
      expect(await screen.findByTestId('project-card')).toHaveTextContent('Usina em Muzambinho');
      expect(mockUseSitingIndicators).toHaveBeenLastCalledWith(true);
    });

    it('on phones, the ranking is a tab of the bottom bar', async () => {
      mockDesktop = false;
      window.history.replaceState(null, '', '/map');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      fireEvent.click(await screen.findByRole('button', { name: 'Municípios' }));
      expect(layer()).toHaveAttribute('data-biomass-type', 'total');
      fireEvent.click(screen.getByRole('button', { name: 'Urbano' }));
      expect(layer()).toHaveAttribute('data-biomass-type', 'urban');
      // A place opens its card, with the ranking out of the way.
      fireEvent.click(screen.getByRole('button', { name: /Campinas/ }));
      expect(screen.queryByRole('button', { name: 'Fechar o ranking' })).not.toBeInTheDocument();
      expect(screen.getByTestId('municipality-highlight')).toHaveAttribute('data-ibge', '3509502');
      // With nothing left to explain the ranking, the reader's own map is back.
      await waitFor(() => expect(param('view')).toBeNull());
      expect(layer()).toHaveAttribute('data-biomass-type', 'total');
    });

    it.each(['Fechar o ranking', 'Municípios', 'Mapa', 'Camadas'])('on phones, leaving the ranking by "%s" gives back the reader’s map', async (name) => {
      mockDesktop = false;
      window.history.replaceState(null, '', '/map?mode=symbols');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(await screen.findByTestId('symbol-layer')).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'Municípios' }));
      await waitFor(() => expect(param('view')).toBe('municipalities'));
      expect(screen.queryByTestId('symbol-layer')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name }));
      expect(await screen.findByTestId('symbol-layer')).toBeInTheDocument();
      await waitFor(() => expect(param('view')).toBeNull());
    });

    it('on phones, gives back the analysis that was painted', async () => {
      mockDesktop = false;
      mockAnalysesEnabled = true;
      window.history.replaceState(null, '', '/map?a=lacuna');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      fireEvent.click(await screen.findByRole('button', { name: 'Municípios' }));
      await waitFor(() => expect(param('a')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Fechar o ranking' }));
      await waitFor(() => expect(param('a')).toBe('lacuna'));
      mockAnalysesEnabled = false;
    });

    it('on phones, a link to the ranking opens its sheet', async () => {
      mockDesktop = false;
      window.history.replaceState(null, '', '/map?view=municipalities');
      render(<MapComponent />);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(await screen.findByRole('button', { name: 'Fechar o ranking' })).toBeInTheDocument();
    });

    it('starts the next plant with everything there is', async () => {
      await open('?tool=gather&hub=3509502&use=urban&take=25');
      tab('potential');
      tab('project');
      expect(screen.getByRole('checkbox', { name: 'Agrícola' })).toBeChecked();
      expect(param('tool')).toBe('gather');
      expect(param('take')).toBeNull();
      expect(param('use')).toBeNull();
    });

    it('signed out, Projeto says what it does and takes no click', async () => {
      mockToolAccess = 'sign_in';
      await open('');
      tab('project');
      expect(within(screen.getByTestId('panel-project')).getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
      expect(screen.queryByTestId('project-card')).not.toBeInTheDocument();
    });
  });
});
