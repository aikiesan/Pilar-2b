/**
 * PILAR-2b V3 - Optimized Geospatial Data Hooks
 * React Query hooks for efficient data fetching and caching
 */

'use client';

import { useQuery } from '@tanstack/react-query';
import { logger } from '@/lib/logger';
import { useAuth } from '@/contexts/AuthContext';
import { useRealSessionState } from '@/lib/betaAccess';
import { geospatialClient } from '@/lib/api/geospatialClient';
import { queryKeys } from '@/lib/queryClient';
import type {
  CodigestionClustersResponse,
  ResidueCNMatrix,
} from '@/types/geospatial';

/**
 * Hook to fetch municipalities GeoJSON with optimized caching
 *
 * Features:
 * - Automatic caching (5 min stale time, 10 min cache time)
 * - Background refetching
 * - Retry on failure
 * - Shared cache across components
 *
 * `enabled` is off on /map's Brazil scope, which draws the bbp layer from the
 * Monitor API instead: the CP2B collection is fetched the first time SP or MG
 * is opened, not before.
 */
export function useGeospatialData(enabled = true) {
  const queryResult = useQuery({
    queryKey: queryKeys.municipalities.geojson(),
    queryFn: async () => {
      logger.debug('Fetching municipalities GeoJSON...');
      try {
        const data = await geospatialClient.getMunicipalitiesGeoJSON();
        logger.info('Municipalities fetched:', data?.features?.length, 'features');
        return data;
      } catch (error) {
        logger.error('Error fetching municipalities:', error);
        throw error;
      }
    },
    staleTime: 1000 * 60 * 5, // 5 minutes - geospatial data doesn't change often
    gcTime: 1000 * 60 * 10, // 10 minutes
    enabled,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  });

  // Return in the old format for backward compatibility
  return {
    data: queryResult.data || null,
    loading: queryResult.isLoading,
    error: queryResult.error as Error | null,
    // Additional React Query features
    isSuccess: queryResult.isSuccess,
    isFetching: queryResult.isFetching,
    refetch: queryResult.refetch,
  };
}

/**
 * Hook to fetch summary statistics with caching
 */
export function useSummaryStatistics() {
  const queryResult = useQuery({
    queryKey: queryKeys.statistics.summary(),
    queryFn: () => geospatialClient.getSummaryStatistics(),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 10,
  });

  return {
    data: queryResult.data || null,
    loading: queryResult.isLoading,
    error: queryResult.error as Error | null,
    isSuccess: queryResult.isSuccess,
    isFetching: queryResult.isFetching,
    refetch: queryResult.refetch,
  };
}

/**
 * Hook to fetch infrastructure layer with caching
 *
 * @param layerType - Type of infrastructure layer
 * @param enabled - Whether the query should run (for conditional loading)
 */
/**
 * National layers live in PostGIS (`infrastructure_features`, migration 023) and
 * are served from /infrastructure/features/{id}/geojson. The older São Paulo
 * layers are still read straight off shapefiles at /infrastructure/{id}/geojson.
 * Routing on the id keeps both working while the SP-only ones are retired.
 */
const NATIONAL_INFRA_LAYERS = new Set([
  'biogas_plant',
  'biodiesel_plant',
  'ethanol_plant',
  'slaughterhouse',
  'biomass_thermal_plant',
  'substation',
  'transmission_line',
  'gas_pipeline_transport',
  'gas_pipeline_distribution',
  // Rota de escoamento do biometano
  'gas_delivery_point',
  'compression_station',
  'gas_processing_unit',
  'gas_pipeline_outflow',
  // Restrição de sítio
  'protected_area_state',
  'indigenous_territory',
  'settlement',
  // Logística
  'highway_state',
  'highway_federal',
]);

/** One infrastructure layer's request, so the panel's counts and the map share one answer. */
export function infrastructureLayerQuery(layerType: string, uf?: string, bbox?: string) {
  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';
  return {
    queryKey: [...queryKeys.infrastructure.layer(layerType), uf ?? bbox ?? 'BR'],
    queryFn: async () => {
      const isNational = NATIONAL_INFRA_LAYERS.has(layerType);
      const path = isNational
        ? `/api/v1/infrastructure/features/${layerType}/geojson`
        : `/api/v1/infrastructure/${layerType}/geojson`;
      // Server-side filters on indexed columns, not client filters — SP biogas
      // plants come back as 51 of 543 rather than all 543.
      //
      // uf where the source ships a real UF code; bbox for the rest. Lines and
      // polygons legitimately cross state borders, so the loader leaves their
      // uf NULL rather than pinning them to one — the spatial filter is the
      // honest one for them, and it rides the GIST index.
      const params = new URLSearchParams();
      if (isNational && uf) params.set('uf', uf);
      if (isNational && bbox) params.set('bbox', bbox);
      const qs = params.toString() ? `?${params}` : '';

      const response = await fetch(`${API_BASE_URL}${path}${qs}`);

      if (!response.ok) {
        throw new Error(`Failed to fetch ${layerType} data: ${response.statusText}`);
      }

      return response.json();
    },
    staleTime: 1000 * 60 * 10, // 10 minutes - infrastructure data rarely changes
    gcTime: 1000 * 60 * 30, // 30 minutes - keep in cache longer
    retry: 2,
  };
}

export function useInfrastructureLayer(
  layerType: string,
  enabled: boolean = true,
  uf?: string,
  bbox?: string
) {
  const queryResult = useQuery({ ...infrastructureLayerQuery(layerType, uf, bbox), enabled });

  return {
    data: queryResult.data || null,
    loading: queryResult.isLoading,
    error: queryResult.error as Error | null,
    isSuccess: queryResult.isSuccess,
    isFetching: queryResult.isFetching,
    refetch: queryResult.refetch,
  };
}

/**
 * Hook to fetch co-digestion opportunity clusters.
 * Lazy by default — only executes when enabled=true (clusters visualization mode active).
 */
export function useCodigestionClusters(params: {
  radiusKm?: number;
  minBiomass?: number;
  enabled?: boolean;
} = {}) {
  const { radiusKm = 30, minBiomass = 1000, enabled = false } = params;
  const queryResult = useQuery({
    queryKey: queryKeys.codigestion.clusters(radiusKm, minBiomass),
    queryFn: () =>
      geospatialClient.getCodigestionClusters({
        radius_km: radiusKm,
        min_biomass_tons: minBiomass,
      }),
    enabled,
    staleTime: 1000 * 60 * 60,   // 1 hour — expensive O(n²) computation
    gcTime:    1000 * 60 * 120,  // 2 hours
    retry: 2,
  });
  return {
    data: queryResult.data as CodigestionClustersResponse | null,
    loading: queryResult.isLoading,
    error: queryResult.error as Error | null,
    isFetching: queryResult.isFetching,
    refetch: queryResult.refetch,
  };
}

/**
 * Hook to fetch C:N ratio matrix for all 11 residue types.
 * Always fetched (cheap, static data used for filter panel badges).
 */
export function useResidueCNMatrix(enabled = true) {
  const queryResult = useQuery({
    queryKey: queryKeys.codigestion.cnMatrix(),
    queryFn: () => geospatialClient.getResidueCNMatrix(),
    enabled,
    staleTime: 1000 * 60 * 60 * 24,  // 24 hours — C:N values are static
    gcTime:    1000 * 60 * 60 * 48,
    retry: 1,
  });
  return {
    data: queryResult.data as ResidueCNMatrix | null,
    loading: queryResult.isLoading,
    error: queryResult.error as Error | null,
  };
}

/**
 * Hook to fetch intermediate regions GeoJSON (133 IBGE regions, enriched with
 * biogas/biomass data). Lazy by default — only fetches when enabled=true.
 */
export function useIntermediateRegionsGeoJSON(params: {
  stateCode?: string;
  enrich?: boolean;
  enabled?: boolean;
} = {}) {
  const { stateCode, enrich = true, enabled = false } = params;
  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

  const queryResult = useQuery({
    queryKey: queryKeys.intermediateRegions.geojson(stateCode),
    queryFn: async () => {
      const url = new URL(`${API_BASE_URL}/api/v1/intermediate-regions/geojson`, window.location.origin);
      url.searchParams.set('enrich', String(enrich));
      if (stateCode) url.searchParams.set('state_code', stateCode);
      const res = await fetch(url.toString());
      if (!res.ok) throw new Error(`Failed to fetch intermediate regions: ${res.statusText}`);
      return res.json();
    },
    enabled,
    staleTime: 1000 * 60 * 30,  // 30 min — region boundaries rarely change
    gcTime:    1000 * 60 * 60,
    retry: 2,
  });

  return {
    data: queryResult.data || null,
    loading: queryResult.isLoading,
    error: queryResult.error as Error | null,
    isFetching: queryResult.isFetching,
    refetch: queryResult.refetch,
  };
}

/**
 * Plants and pipeline distance per municipality, for the map's two
 * infrastructure analyses. Fetched only once one of them is chosen: the first
 * request costs the backend a few seconds (it is cached there after that).
 */
export function useSitingIndicators(enabled: boolean) {
  return useQuery({
    queryKey: ['siting-indicators'],
    queryFn: () => geospatialClient.getSitingIndicators(),
    enabled,
    staleTime: 6 * 60 * 60 * 1000,
    gcTime: 6 * 60 * 60 * 1000,
    retry: 1,
  });
}

/**
 * Land cover per municipality for one year (MapBiomas Collection 11, SP and
 * MG), for the map's Compare and Find similar tools.
 *
 * Signed-in only: gate `enabled` on useMapToolAccess() === 'allowed', or the
 * request is a guaranteed 401. Long staleTime like useSitingIndicators: the
 * table changes only when it is reloaded.
 */
export function useMunicipalityLandCover(year: number, enabled: boolean) {
  return useQuery({
    queryKey: ['municipality-land-cover', year],
    queryFn: () => geospatialClient.getMunicipalityLandCover(year),
    enabled,
    staleTime: 6 * 60 * 60 * 1000,
    gcTime: 6 * 60 * 60 * 1000,
    retry: false, // a 401 will never succeed on retry
  });
}

/**
 * The Truck reach sites, kept for the session. Signed-in only: gate `enabled`
 * on useMapToolAccess() === 'allowed'.
 */
export function useTruckSites(enabled: boolean) {
  return useQuery({
    queryKey: ['truck-sites'],
    queryFn: () => geospatialClient.getTruckSites(),
    enabled,
    staleTime: 6 * 60 * 60 * 1000,
    gcTime: 6 * 60 * 60 * 1000,
    retry: false, // a 401 will never succeed on retry
  });
}

/**
 * One site's truck reach. Signed-in only: gate `enabled` on
 * useMapToolAccess() === 'allowed'.
 */
export function useTruckReach(siteId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['truck-reach', siteId],
    queryFn: () => geospatialClient.getTruckReach(siteId as string),
    enabled: enabled && siteId !== null,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false, // a 401 or 404 will never succeed on retry
  });
}

/**
 * Full properties for one municipality, fetched on demand.
 *
 * The collection is served slim (`fields=map`), so the tooltip and panel top up
 * from here when a municipality is actually pointed at. React Query caches per
 * ibge_code, so hovering the same polygon twice costs one request; `enabled`
 * keeps it from firing until there is something to fetch.
 *
 * Long staleTime because these values only change when the data is re-promoted,
 * which is a deliberate deploy step, not something that drifts under the user.
 */
export function useMunicipalityMetrics(ibgeCode: string | null) {
  return useQuery({
    queryKey: ['municipality-metrics', ibgeCode],
    queryFn: () => geospatialClient.getMunicipalityMetrics(ibgeCode as string),
    enabled: Boolean(ibgeCode),
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
  });
}

// The open-mode synthetic user (contexts/AuthContext.tsx) has this id.
const SYNTHETIC_USER_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Who the registry cache belongs to: the real account's id, or 'anon'. Null
 * while that is not known yet (before mount, or a token whose profile has not
 * loaded and still shows the synthetic user): fetching then would file one
 * person's list under another key. Changes on login and logout.
 */
function useRegistrySessionKey(): string | null {
  const session = useRealSessionState();
  const { user } = useAuth();
  if (session === null) return null;
  if (!session) return 'anon';
  if (!user || user.id === SYNTHETIC_USER_ID) return null;
  return user.id;
}

/**
 * The registry analyses this account may see (GET /analyses). Never reused
 * across accounts: keyed by session, always stale, dropped from memory as soon
 * as nothing reads it. AuthContext also clears the whole cache on login/logout.
 */
export function useRegistryAnalyses(enabled: boolean) {
  const sessionKey = useRegistrySessionKey();
  return useQuery({
    queryKey: ['registry-analyses', sessionKey],
    queryFn: () => geospatialClient.getRegistryAnalyses(),
    enabled: enabled && sessionKey !== null,
    staleTime: 0,
    gcTime: 0,
    retry: 1,
  });
}

/** One registry analysis; null data when the account may not see it. */
export function useRegistryAnalysis(id: string | null, enabled: boolean) {
  const sessionKey = useRegistrySessionKey();
  return useQuery({
    queryKey: ['registry-analysis', id, sessionKey],
    queryFn: () => geospatialClient.getRegistryAnalysis(id as string),
    enabled: enabled && Boolean(id) && sessionKey !== null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}
