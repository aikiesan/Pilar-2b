'use client';

/**
 * How many places each map layer has in the scope, for the Camadas list. The
 * country's counts come from the layer index; a state's are the points the map
 * would draw there, asked with the map's own request, so turning the layer on
 * needs no second one; a region's are its states' points in the country's layer. The index also says which layers have nothing loaded.
 * Until an answer arrives, or if it fails, there is simply no count.
 */
import { useQueries, useQuery } from '@tanstack/react-query';
import { isRegion, statesOf } from '@/data/brazilStates';
import { placeFeatures } from '@/lib/placeFeatures';
import { infrastructureLayerQuery } from '@/hooks/useGeospatialData';
import { NATIONAL_INFRA_LAYERS, SCOPED_LAYER_IDS } from '@/lib/mapLayers';

/** 'BR', a state's letters ("PR") or a region's id ("sul"). */
export type LayerScope = string;
type LayerIndex = { layers: { layer_id: string; features: number }[] };

async function fetchIndex(): Promise<LayerIndex> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/v1/infrastructure/layers`);
  if (!res.ok) throw new Error(`layer index: ${res.status}`);
  return res.json();
}

/** `ids`: the layers in sight, the only ones counted. `on`: the list is on screen; until it is, nothing is asked. */
export function useLayerCounts(scope: LayerScope, ids: readonly string[], on = true): { counts: Record<string, number>; missing: ReadonlySet<string> } {
  const index = useQuery({ queryKey: ['infrastructure', 'index'], queryFn: fetchIndex, staleTime: 1000 * 60 * 10, retry: 1, enabled: on });
  const loaded = Array.isArray(index.data?.layers) ? new Map(index.data.layers.map((l) => [l.layer_id, l.features])) : null;
  const counted = scope === 'BR' || !on ? [] : ids.filter((id) => SCOPED_LAYER_IDS.has(id) && loaded?.has(id));
  const region = isRegion(scope) ? statesOf(scope).map((s) => s.sigla) : null;
  const inPlace = useQueries({ queries: counted.map((id) => infrastructureLayerQuery(id, region ? undefined : scope)) });

  const counts: Record<string, number> = {};
  if (scope === 'BR') {
    for (const id of SCOPED_LAYER_IDS) {
      const n = loaded?.get(id);
      if (n !== undefined) counts[id] = n;
    }
  } else {
    counted.forEach((id, i) => {
      const data = inPlace[i].data;
      if (Array.isArray(data?.features)) counts[id] = (region ? placeFeatures(data, region) : data).features.length;
    });
  }
  const missing = new Set<string>(loaded ? NATIONAL_INFRA_LAYERS.map((l) => l.id).filter((id) => !loaded.get(id)) : []);
  return { counts, missing };
}
