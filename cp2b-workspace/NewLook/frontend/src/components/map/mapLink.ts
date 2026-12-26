/**
 * What a /map link describes, read in one place: the map opens with it, and Back
 * and Forward put the same view back (MapComponent, `restoreView`). Two readers
 * of the same link could come to disagree about it.
 *
 * The Monitor's own view (crop, year, area, feed) is read by its three hooks
 * (useBrazilView, useCropMap, useFeedstockView), each with a `restore` of its own.
 */
import { hasBiogas, type MapScope } from '@/data/brazilStates';
import { MONITOR_ENABLED } from '@/features/monitor/flags';
import { isRegistryRef, readAnalysisRef, type MapAnalysisRef } from '@/lib/analysisRegistry';
import { MAP_ANALYSES_ENABLED } from '@/lib/featureFlags';
import { isFeedstock } from '@/lib/feedstock';
import { DISPLAY_METRICS } from '@/lib/mapMetrics';
import { isMapToolAvailable, parseMapToolParams, type MapToolId, type MapToolUrlState } from '@/lib/mapTools';
import { isRankingMeasure, type RankingMeasure } from '@/lib/ranking';
import type { DisplayMetric } from '@/types/geospatial';
import type { BiomassType, ResidueType, VisualizationMode } from '@/types/map';
import type { MapPanelTab } from './MapDock';
import { parseScopeParam } from './mapScopeParam';

const VALID_RESIDUES: ResidueType[] = [
  'sugarcane', 'soybean', 'corn', 'coffee', 'citrus',
  'cattle', 'swine', 'poultry', 'aquaculture', 'rsu', 'rpo', 'sewage',
];
const VALID_BIOMASS: BiomassType[] = ['total', 'agricultural', 'livestock', 'urban'];
const VALID_VIZ: VisualizationMode[] = ['choropleth', 'dots', 'symbols', 'clusters'];
/** The views Pontos and Símbolos replaced, so their old links still open something close. */
const LEGACY_VIZ: Record<string, VisualizationMode> = { heatmap: 'dots', bubble: 'symbols' };

export const MG_DISABLED_RESIDUES: ReadonlySet<ResidueType> = new Set<ResidueType>(['aquaculture', 'rpo', 'sewage']);
export const sanitizeResiduesForScope = (scope: MapScope, residues: ResidueType[]): ResidueType[] =>
  scope === '31' ? residues.filter((residue) => !MG_DISABLED_RESIDUES.has(residue)) : residues;

export interface MapLink {
  scope: MapScope;
  /** The place has the Monitor only: the rest of the CP2B view is not in its links. */
  onMonitor: boolean;
  mode: VisualizationMode;
  type: BiomassType;
  residues: ResidueType[];
  /** The link named residues this place does not have. */
  residuesDropped: boolean;
  metric: DisplayMetric;
  /** The change between the first and the last year. */
  change: boolean;
  ranking: boolean;
  rankBy: RankingMeasure;
  analysis: MapAnalysisRef | null;
  /** The analysis is a registry one, whether or not its name is well formed. */
  registry: boolean;
  /** Every tool's picks, and the tool that opens with them. */
  tools: MapToolUrlState;
  tool: MapToolId | null;
  /** The tool opens with a pick of its own, which the map frames. */
  arrival: MapToolId | null;
  /** The municipality to select: `m` (IBGE code), or `q`, the search of older links. */
  pick: string | null;
  /** The panel's tab for what the link paints. */
  tab: MapPanelTab;
}

/**
 * Urbano used to switch Biomassa to methane, which has no button any more, so its links still name it. São Paulo
 * has the values; Minas Gerais has none, and opens on Biomassa as before.
 */
const readMetric = (raw: string | null, scope: MapScope): DisplayMetric =>
  DISPLAY_METRICS.includes(raw as DisplayMetric) || (raw === 'methane_m3' && scope !== '31') ? (raw as DisplayMetric) : 'biomass_tons';

const hasPick = ({ tool, land, compare, gather, similar, truck }: MapToolUrlState): boolean =>
  (tool === 'land' && land.point !== null) ||
  (tool === 'compare' && compare.pair.length > 0) ||
  (tool === 'gather' && (gather.point !== null || gather.hub !== null)) ||
  (tool === 'similar' && similar.of !== null) ||
  (tool === 'truck' && truck.site !== null);

export function readMapLink(search: string, defaults: { type?: BiomassType; pick?: string } = {}): MapLink {
  const params = new URLSearchParams(search);
  const scope = parseScopeParam(params.get('scope'), params, MONITOR_ENABLED);
  const onMonitor = !hasBiogas(scope);

  // Held back with MAP_ANALYSES_ENABLED: an old ?a= link opens the plain map,
  // unless it opens the Cruzar tool, which shows it to approved accounts.
  // A registry link (?a=r:<id>) is not held back: the API decides who sees it.
  const rawAnalysis = params.get('a');
  const registry = rawAnalysis?.startsWith('r:') ?? false;
  const analysis = readAnalysisRef(MAP_ANALYSES_ENABLED || registry || params.get('tool') === 'cross' ? rawAnalysis : null);

  const rawMode = params.get('mode') ?? '';
  const mode = LEGACY_VIZ[rawMode] ?? rawMode;
  const type = params.get('type') as BiomassType;
  const named = (params.get('r') ?? '').split(',').filter((r): r is ResidueType => VALID_RESIDUES.includes(r as ResidueType));
  const residues = sanitizeResiduesForScope(scope, named);
  const by = params.get('by');

  const tools = parseMapToolParams(params);
  // Brazil has no tools (they read the CP2B collection): a scope=br link that names one opens without it,
  // and the tool-URL effect then drops its parameters.
  // A registry link opens Cruzar: its reading, or why there is none, lives there.
  const tool = onMonitor ? null : isMapToolAvailable(tools.tool) ? tools.tool : registry ? 'cross' : null;
  const ranking = !onMonitor && params.get('view') === 'municipalities';
  const monitorOn = onMonitor || (MONITOR_ENABLED && (params.has('crop') || isFeedstock(params.get('feed'))));

  return {
    scope,
    onMonitor,
    // An analysis paints the choropleth, so ?a= wins over any other ?mode=.
    mode: analysis === null && VALID_VIZ.includes(mode as VisualizationMode) ? (mode as VisualizationMode) : 'choropleth',
    type: VALID_BIOMASS.includes(type) ? type : (defaults.type ?? 'total'),
    residues,
    residuesDropped: residues.length !== named.length,
    metric: readMetric(params.get('metric'), scope),
    change: MONITOR_ENABLED && params.get('change') === '1',
    ranking,
    rankBy: isRankingMeasure(by) ? by : 'total',
    analysis,
    registry,
    tools,
    tool,
    arrival: hasPick(tools) ? tools.tool : null,
    pick: params.get('m') ?? params.get('q') ?? (defaults.pick || null),
    tab: ranking ? 'municipalities'
      : !onMonitor && tools.tool === 'gather' ? 'project'
        : monitorOn ? 'monitor'
          : registry || analysis !== null || isMapToolAvailable(tools.tool) ? 'analyses' : 'potential',
  };
}

/** The registry analysis a link asks for, when its name is well formed. */
export const registryRefOf = ({ analysis }: MapLink): MapAnalysisRef | null => (analysis !== null && isRegistryRef(analysis) ? analysis : null);
