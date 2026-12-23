/**
 * TanStack Query hooks, one per route. Every key carries the concrete
 * release id, resolved from /releases first, so a new current release is a new
 * key and nothing from an old release is ever shown under a new label.
 */
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { placeParams } from '@/data/brazilStates'
import { fetchMonitor, MonitorApiError, type Params, type Route } from './client'
import type {
  ChecksResponse,
  CoverageResponse,
  CropsResponse,
  FeedstockMapResponse,
  FeedstockSeriesResponse,
  GeometryResponse,
  MapLevel,
  MapResponse,
  MapSource,
  Metric,
  PlaceCropsResponse,
  PointGeometryResponse,
  ReleasesResponse,
  TimeseriesResponse,
} from './types'

export const monitorKeys = {
  all: ['monitor'] as const,
  route: (route: Route, release: number | null, params: Params = {}) =>
    ['monitor', route, release, params] as const,
}

/** A release's data never changes, and 4xx answers are final. */
const stable = {
  staleTime: Infinity,
  gcTime: 30 * 60 * 1000,
  retry: (count: number, error: unknown) =>
    !(error instanceof MonitorApiError && error.status >= 400 && error.status < 500) && count < 2,
} as const

/**
 * The release list is the one answer that changes: the API keeps it for 60 s (PR #72), so the page
 * asks again after that and a new current release becomes a new key for everything else.
 * `enabled` lets a host that shows the Monitor only in one scope (/map) skip it elsewhere.
 */
export const RELEASES_STALE_MS = 60 * 1000

export function useReleases(enabled = true) {
  return useQuery({
    queryKey: monitorKeys.route('releases', null),
    queryFn: ({ signal }) => fetchMonitor<ReleasesResponse>('releases', {}, { signal }),
    ...stable,
    staleTime: RELEASES_STALE_MS,
    enabled,
  })
}

/**
 * The current release id from /releases (shared, cached), for the dev fixtures: their samples were
 * captured without `release` for the current release only. Not the requested release, which may be
 * an older one. Requests wait for /releases, which the page reads first anyway.
 */
function useCurrentReleaseId(enabled: boolean): { id: number | undefined; ready: boolean } {
  // Observes /releases only while the caller would fetch: a hook with no release (SP and MG on /map, or the
  // Monitor switched off) must add no enabled observer, or the shared query goes out anyway.
  const releases = useReleases(enabled)
  return { id: releases.data?.releases.find(r => r.is_current)?.release_id, ready: releases.data !== undefined }
}

function useReleaseQuery<T>(route: Route, release: number | null, params: Params, enabled = true) {
  const current = useCurrentReleaseId(enabled && release !== null)
  return useQuery({
    queryKey: monitorKeys.route(route, release, params),
    queryFn: ({ signal }) =>
      fetchMonitor<T>(route, { ...params, release: release ?? undefined }, { signal, currentReleaseId: current.id }),
    enabled: enabled && release !== null && current.ready,
    ...stable,
  })
}

export const useCrops = (release: number | null) => useReleaseQuery<CropsResponse>('crops', release, {})
export const useCoverage = (release: number | null) => useReleaseQuery<CoverageResponse>('coverage', release, {})
export const useChecks = (release: number | null) => useReleaseQuery<ChecksResponse>('checks', release, {})

export function useGeometry(release: number | null, level: MapLevel) {
  const current = useCurrentReleaseId(release !== null)
  return useQuery({
    queryKey: monitorKeys.route('geometry', release, { level }),
    queryFn: ({ signal }) =>
      fetchMonitor<GeometryResponse>('geometry', { level, release: release ?? undefined }, { signal, currentReleaseId: current.id }),
    enabled: release !== null && current.ready,
    ...stable,
    gcTime: Infinity,
  })
}

/**
 * One point inside each municipality, for the Dots display. Fetched only when it is needed
 * (Dots at municipality level), then kept for the session like the outlines.
 */
export function useMunicipalityPoints(release: number | null, enabled: boolean) {
  const current = useCurrentReleaseId(enabled && release !== null)
  return useQuery({
    queryKey: monitorKeys.route('geometry', release, { level: 'municipality', kind: 'point' }),
    queryFn: ({ signal }) =>
      fetchMonitor<PointGeometryResponse>(
        'geometry',
        { level: 'municipality', kind: 'point', release: release ?? undefined },
        { signal, currentReleaseId: current.id }
      ),
    enabled: enabled && release !== null && current.ready,
    ...stable,
    gcTime: Infinity,
  })
}

export interface MapRequest {
  crop: string
  metric: Metric
  source: MapSource
  year: number
  level: MapLevel
  /** One state's or one region's values, with classes of its own; municipality level only. */
  uf?: string
  region?: string
}

export function useMapValues(release: number | null, request: MapRequest | null) {
  const current = useCurrentReleaseId(release !== null && request !== null)
  return useQuery({
    queryKey: monitorKeys.route('map', release, { ...(request ?? {}) }),
    queryFn: ({ signal }) =>
      fetchMonitor<MapResponse>('map', { ...request, release: release ?? undefined }, { signal, currentReleaseId: current.id }),
    enabled: release !== null && request !== null && current.ready,
    // The previous answer stays on screen while the next loads only when nothing but the year changed: another
    // crop's, quantity's, source's or release's values never show under the new label, a uf map never colours
    // municipalities, and one place's classes never colour another.
    placeholderData: (prev, prevQuery) =>
      prev !== undefined &&
      request !== null &&
      prevQuery?.queryKey[2] === release &&
      (['crop', 'metric', 'source', 'level', 'uf', 'region'] as const).every((key) => prev[key] === request[key])
        ? keepPreviousData(prev)
        : undefined,
    ...stable,
  })
}

/** What a state or a region grows, over which years, and on how much land. `undefined` (Brazil) asks nothing. */
export const usePlaceCrops = (release: number | null, place: string | undefined) =>
  useReleaseQuery<PlaceCropsResponse>('place-crops', release, placeParams(place), place !== undefined)

export function useTimeseries(
  release: number | null,
  request: { crop: string; level: string; code: string; metric: Metric } | null
) {
  return useReleaseQuery<TimeseriesResponse>('timeseries', release, { ...(request ?? {}) }, request !== null)
}

export interface AreasResponse {
  release_id: number
  release_label: string
  areas: { level: string; code: string; name: string | null; uf?: string; cd_uf?: string; rgint?: string }[]
}

/** Names of one level's areas (a municipality's intermediate region; the place search's municipalities). */
export const useAreas = (release: number | null, level: MapLevel | 'brazil') =>
  useReleaseQuery<AreasResponse>('areas', release, { level })

/** The API caches a feedstock answer for 15 min; the page keeps it as long. */
export const FEEDSTOCK_STALE_MS = 15 * 60 * 1000

/**
 * One feedstock variable (PR #84). `year` omitted asks for the last non-preliminary year; the answer
 * carries every year the variable has. `null` asks nothing.
 */
export interface FeedstockRequest {
  variable: string
  year?: number | null
  /** One state's or one region's values, with classes of its own. */
  uf?: string
  region?: string
}

const feedstockQuery = (request: FeedstockRequest | null) => ({
  queryKey: monitorKeys.route('feedstock-map', null, { variable: request?.variable, year: request?.year ?? undefined, uf: request?.uf, region: request?.region }),
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchMonitor<FeedstockMapResponse>('feedstock-map', { variable: request?.variable, year: request?.year, uf: request?.uf, region: request?.region }, { signal }),
  ...stable,
  staleTime: FEEDSTOCK_STALE_MS,
})

export function useFeedstockMap(request: FeedstockRequest | null) {
  return useQuery({
    ...feedstockQuery(request),
    enabled: request !== null,
    placeholderData: (prev: FeedstockMapResponse | undefined) =>
      prev !== undefined && prev.variable === request?.variable && prev.uf === request?.uf && prev.region === request?.region ? keepPreviousData(prev) : undefined,
  })
}

/** One feedstock variable over its years, for a municipality, a state, a region or Brazil. `null` asks nothing. */
export function useFeedstockSeries(request: { variable: string; level: FeedstockSeriesResponse['level']; code: string } | null) {
  return useQuery({
    queryKey: monitorKeys.route('feedstock-timeseries', null, { ...(request ?? {}) }),
    queryFn: ({ signal }) => fetchMonitor<FeedstockSeriesResponse>('feedstock-timeseries', { ...request }, { signal }),
    enabled: request !== null,
    ...stable,
    staleTime: FEEDSTOCK_STALE_MS,
  })
}

/** Which of these variables the place has no positive value for, once answered. The same requests the map paints with. */
export function useEmptyFeedstocks(variables: readonly string[], place?: string): ReadonlySet<string> {
  const answers = useQueries({ queries: variables.map((variable) => feedstockQuery({ variable, ...placeParams(place) })) })
  return new Set(variables.filter((_, i) => answers[i].data?.counts.with_value === 0))
}
