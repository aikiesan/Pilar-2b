/**
 * The Municípios tab's ranking: one state's municipalities by biomethane, whole
 * or from one origin, in the map's scenario. The value is the one the map paints
 * (the metric's own accessor), so a row and its polygon never disagree.
 *
 * The order is the public ranking page's (lib/regionIndex, compareRanked):
 * ties share the position, then population, then name. That page ranks by CP2b
 * N4 methane, of which the Real scenario's biomethane is a fixed multiple. A
 * municipality without a value has no position and is not listed.
 */
import type { MapScenarioKey } from '@/data/scenarioFactors';
import { RESIDUES_BY_SECTOR } from '@/lib/biomassAvailability';
import { getMetricSpec } from '@/lib/mapMetrics';
import { SPLIT_SECTORS, type SplitSector } from '@/lib/sectorSplit';
import type { MunicipalityFeature } from '@/types/geospatial';
import type { BiomassType, ResidueType } from '@/types/map';

export const RANKING_MEASURES = ['total', ...SPLIT_SECTORS] as const;
export type RankingMeasure = 'total' | SplitSector;
export const isRankingMeasure = (value: unknown): value is RankingMeasure =>
  (RANKING_MEASURES as readonly unknown[]).includes(value);

export const RANKING_PAGE_SIZE = 15;

export interface RankedMunicipality {
  code: string;
  name: string;
  /** Biomethane, m³ a year. */
  value: number;
  /** Shared by equal values. */
  position: number;
}

/** What the map paints for a measure: its origin, and that origin's residues. */
export function rankContext(measure: RankingMeasure): { biomassType: BiomassType; selectedResidues: ResidueType[] } {
  return { biomassType: measure, selectedResidues: measure === 'total' ? [] : [...RESIDUES_BY_SECTOR[measure]] };
}

export function rankMunicipalities(
  features: readonly MunicipalityFeature[],
  /** The state's two digits: 35 or 31. */
  state: string,
  measure: RankingMeasure,
  scenario: MapScenarioKey,
): RankedMunicipality[] {
  const spec = getMetricSpec('biomethane_m3');
  const context = { ...rankContext(measure), scenario };
  const rows = features.flatMap(({ properties }) => {
    const code = String(properties?.ibge_code ?? '');
    if (!code.startsWith(state)) return [];
    const { value } = spec.rawValue(properties, context);
    if (value === null) return [];
    const population = (properties as unknown as Record<string, unknown>).population;
    return [{ code, name: String(properties.name ?? code), value, population: typeof population === 'number' ? population : -1 }];
  });
  rows.sort((a, b) => b.value - a.value || b.population - a.population || a.name.localeCompare(b.name, 'pt-BR'));
  let position = 0;
  return rows.map(({ code, name, value }, i) => {
    if (i === 0 || value !== rows[i - 1].value) position = i + 1;
    return { code, name, value, position };
  });
}
