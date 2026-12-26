/**
 * The map's click tools: which exist, which the Tools menu offers, and how each
 * keeps itself in the URL.
 *
 * One tool is open at a time, named by ?tool=. Each tool has its own params,
 * and switching or closing a tool clears every tool param, never the map's own
 * (?m= profile, ?a= analysis, ?scope= state, filters). That is why Compare and
 * Find similar do not use the names a brief first gave them: `a` and `scope`
 * already belong to the map.
 *
 *   land     ?tool=land&lat&lng&radius
 *   compare  ?tool=compare&pair=<ibge>,<ibge>
 *   cross    ?tool=cross, the analysis in the map's own ?a=<id>
 *   gather   ?tool=gather&lat&lng&radius (25, 50 or 100 km)  or  ?tool=gather&hub=<ibge>,
 *            with &use=agricultural,urban (some origins only) and &take=25|50 (a part of them)
 *   similar  ?tool=similar&of=<ibge>&within=state|both
 *   truck    ?tool=truck&site=<site_id>&t=30|60|90
 *
 * Every built tool is offered, with or without MAP_ANALYSES_ENABLED: the
 * tools work only for an approved account, so the switch that keeps the
 * analyses off the public map does not hold them back. Who may USE a tool is
 * useMapToolAccess().
 */

import {
  DEFAULT_LAND_AROUND_RADIUS,
  isLandAroundRadius,
  type LandAroundPoint,
  type LandAroundRadius,
} from '@/lib/landAround';
import { isComparable } from '@/lib/compare';
import { DEFAULT_GATHER_RADIUS, isGatherRadius, isGatherTake, type GatherRadius, type GatherTake } from '@/lib/gather';
import { SPLIT_SECTORS, type SplitSector } from '@/lib/sectorSplit';
import { DEFAULT_TRUCK_LIMIT, isTruckLimit, readSiteId, type TruckLimit } from '@/lib/truckReach';

export type MapToolId = 'land' | 'compare' | 'cross' | 'gather' | 'similar' | 'truck';

export const MAP_TOOL_IDS: readonly MapToolId[] = ['land', 'compare', 'cross', 'gather', 'similar', 'truck'];

/**
 * Tools that are built. A tool joins this list in the step that builds it;
 * until then it is left out of the menu and its links open the plain map.
 */
export const BUILT_MAP_TOOLS: readonly MapToolId[] = ['land', 'compare', 'cross', 'gather', 'similar', 'truck'];

export function isMapToolId(value: unknown): value is MapToolId {
  return typeof value === 'string' && (MAP_TOOL_IDS as readonly string[]).includes(value);
}

/** The tools the Tools menu offers, in menu order. */
export function availableMapTools(): MapToolId[] {
  return MAP_TOOL_IDS.filter((id) => BUILT_MAP_TOOLS.includes(id));
}

export function isMapToolAvailable(id: MapToolId | null): id is MapToolId {
  return id !== null && availableMapTools().includes(id);
}

export type SimilarWithin = 'state' | 'both';

export interface MapToolUrlState {
  tool: MapToolId | null;
  land: { point: LandAroundPoint | null; radius: LandAroundRadius };
  compare: { pair: string[] };
  gather: { point: LandAroundPoint | null; radius: GatherRadius; hub: string | null; sources: SplitSector[]; take: GatherTake };
  similar: { of: string | null; within: SimilarWithin };
  truck: { site: string | null; limit: TruckLimit };
}

/** Every param a tool may write; cleared together on each write. */
const TOOL_PARAMS = ['tool', 'lat', 'lng', 'radius', 'pair', 'hub', 'use', 'take', 'of', 'within', 'site', 't'] as const;

const IBGE = /^\d{7}$/;

function readPoint(params: URLSearchParams): LandAroundPoint | null {
  const latRaw = params.get('lat');
  const lngRaw = params.get('lng');
  const lat = latRaw === null || latRaw.trim() === '' ? NaN : Number(latRaw);
  const lng = lngRaw === null || lngRaw.trim() === '' ? NaN : Number(lngRaw);
  const valid = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return valid ? { lat, lng } : null;
}

function readGatherRadius(params: URLSearchParams): GatherRadius {
  const raw = Number(params.get('radius'));
  return isGatherRadius(raw) ? raw : DEFAULT_GATHER_RADIUS;
}

/** The origins a plant uses; all of them when the link names none it knows. */
function readSources(params: URLSearchParams): SplitSector[] {
  const named = (params.get('use') ?? '').split(',');
  const known = SPLIT_SECTORS.filter((s) => named.includes(s));
  return known.length > 0 ? known : [...SPLIT_SECTORS];
}

function readTake(params: URLSearchParams): GatherTake {
  const raw = Number(params.get('take'));
  return isGatherTake(raw) ? raw : 100;
}

function readRadius(params: URLSearchParams): LandAroundRadius {
  const raw = Number(params.get('radius'));
  return isLandAroundRadius(raw) ? raw : DEFAULT_LAND_AROUND_RADIUS;
}

function readIbge(value: string | null): string | null {
  return value !== null && IBGE.test(value) ? value : null;
}

/** The empty state: no tool open, every tool at its defaults. */
export function emptyMapToolState(): MapToolUrlState {
  return {
    tool: null,
    land: { point: null, radius: DEFAULT_LAND_AROUND_RADIUS },
    compare: { pair: [] },
    gather: { point: null, radius: DEFAULT_GATHER_RADIUS, hub: null, sources: [...SPLIT_SECTORS], take: 100 },
    similar: { of: null, within: 'state' },
    truck: { site: null, limit: DEFAULT_TRUCK_LIMIT },
  };
}

/**
 * Reads the open tool and its params from a query string. Only the open tool's
 * params are read; anything malformed falls back quietly to the default.
 */
export function parseMapToolParams(search: string | URLSearchParams): MapToolUrlState {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const state = emptyMapToolState();
  const raw = params.get('tool');
  if (!isMapToolId(raw)) return state;
  state.tool = raw;
  switch (raw) {
    case 'land':
      state.land = { point: readPoint(params), radius: readRadius(params) };
      break;
    case 'compare': {
      const codes = (params.get('pair') ?? '').split(',').map((c) => readIbge(c.trim()));
      // Only São Paulo and Minas Gerais municipalities can be A or B (isComparable).
      state.compare = { pair: Array.from(new Set(codes.filter((c): c is string => c !== null && isComparable(c)))).slice(0, 2) };
      break;
    }
    case 'gather':
      state.gather = { point: readPoint(params), radius: readGatherRadius(params), hub: readIbge(params.get('hub')), sources: readSources(params), take: readTake(params) };
      break;
    case 'similar':
      state.similar = { of: readIbge(params.get('of')), within: params.get('within') === 'both' ? 'both' : 'state' };
      break;
    case 'truck': {
      const limit = Number(params.get('t'));
      state.truck = { site: readSiteId(params.get('site')), limit: isTruckLimit(limit) ? limit : DEFAULT_TRUCK_LIMIT };
      break;
    }
  }
  return state;
}

/**
 * The map's query string as it stands, for links that come back to it (after
 * sign-in): they keep the scope, scenario, mode and filters. Empty on the server.
 */
export function currentMapSearch(): string {
  return typeof window === 'undefined' ? '' : window.location.search;
}

/**
 * The query the map opens with. The router's search params when there are
 * some to read: right after a client-side navigation (back from sign-in) the
 * page renders before the browser's address changes, so window.location
 * still holds the previous page's query. The address bar only outside the
 * app router (null).
 */
export function initialMapSearch(route: { toString(): string } | null): string {
  if (route) return route.toString();
  return typeof window === 'undefined' ? '' : window.location.search.replace(/^\?/, '');
}

/**
 * Writes the open tool's params into a copy of the query string, leaving every
 * other param as it was. No tool removes all of them.
 */
export function writeMapToolParams(
  search: string | URLSearchParams,
  state: Pick<MapToolUrlState, 'tool'> & Partial<Omit<MapToolUrlState, 'tool' | 'gather'>> & {
    gather?: Omit<MapToolUrlState['gather'], 'sources' | 'take'> & Partial<Pick<MapToolUrlState['gather'], 'sources' | 'take'>>;
  },
): URLSearchParams {
  const params = new URLSearchParams(search);
  for (const key of TOOL_PARAMS) params.delete(key);
  if (!state.tool) return params;
  params.set('tool', state.tool);
  const point = (p: LandAroundPoint | null | undefined) => {
    if (!p) return;
    params.set('lat', p.lat.toFixed(4));
    params.set('lng', p.lng.toFixed(4));
  };
  switch (state.tool) {
    case 'land':
      point(state.land?.point);
      params.set('radius', String(state.land?.radius ?? DEFAULT_LAND_AROUND_RADIUS));
      break;
    case 'compare':
      if (state.compare?.pair.length) params.set('pair', state.compare.pair.join(','));
      break;
    case 'gather':
      if (state.gather?.hub) {
        params.set('hub', state.gather.hub);
        if (state.gather.radius !== DEFAULT_GATHER_RADIUS) params.set('radius', String(state.gather.radius));
      } else {
        point(state.gather?.point);
        params.set('radius', String(state.gather?.radius ?? DEFAULT_GATHER_RADIUS));
      }
      if (state.gather?.sources && state.gather.sources.length < SPLIT_SECTORS.length) params.set('use', state.gather.sources.join(','));
      if (state.gather?.take && state.gather.take !== 100) params.set('take', String(state.gather.take));
      break;
    case 'similar':
      if (state.similar?.of) params.set('of', state.similar.of);
      if (state.similar?.within === 'both') params.set('within', 'both');
      break;
    case 'truck':
      if (state.truck?.site) params.set('site', state.truck.site);
      params.set('t', String(state.truck?.limit ?? DEFAULT_TRUCK_LIMIT));
      break;
  }
  return params;
}
