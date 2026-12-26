/**
 * Planted forest in the Biomass Monitor: the hectares of silviculture per
 * municipality of São Paulo and Minas Gerais, from the land cover the platform
 * already serves (lib/landCover, MapBiomas), in the shape of a feedstock map so
 * the map, the legend and the place card treat it like any other biomass.
 *
 * The hectares are the served ones. Only the class limits are cut here, over
 * the state in view, with the rule the API uses for every other biomass
 * (monitor_service._quantile_breaks), since this route serves none.
 */
import type { FeedstockMapResponse } from '@/features/monitor/api/types';
import type { LandCoverResponse } from '@/lib/landCover';
import { PLANTED_FOREST } from '@/lib/feedstock';

const STATE_CODE = { SP: '35', MG: '31' } as const;

/** Four inner edges of five quantile classes over the positive values (Python's `quantiles(n=5, method="inclusive")`). */
export function quintileBreaks(values: readonly (number | null)[]): [number, number, number, number] | null {
  const pos = values.filter((v): v is number => v !== null && v > 0).sort((a, b) => a - b);
  if (pos.length < 5) return null;
  const edge = (i: number) => {
    const at = i * (pos.length - 1);
    const j = Math.floor(at / 5);
    const rest = at % 5;
    return (pos[j] * (5 - rest) + pos[j + 1] * rest) / 5;
  };
  return [edge(1), edge(2), edge(3), edge(4)];
}

export function plantedForestMap(response: LandCoverResponse | undefined, uf: 'SP' | 'MG'): FeedstockMapResponse | undefined {
  if (!response?.available) return undefined;
  const at = response.groups.indexOf('silviculture');
  const rows = Object.entries(response.data).filter(([code]) => code.startsWith(STATE_CODE[uf]));
  const values: Record<string, number | null> = Object.fromEntries(rows.map(([code, hectares]) => [code, hectares[at] ?? null]));
  const all = Object.values(values);
  return {
    variable: PLANTED_FOREST,
    source: 'mapbiomas',
    source_label: response.source,
    year: response.year,
    years: response.years,
    level: 'municipality',
    unit: 'ha',
    rule: 'land_cover_silviculture',
    spatial_unit: 'municipality',
    preliminary: false,
    values,
    counts: { with_value: all.filter((v) => v !== null && v > 0).length, total: all.length },
    breaks: quintileBreaks(all),
    classing: 'quantile',
    breaks_source: 'client',
  };
}
