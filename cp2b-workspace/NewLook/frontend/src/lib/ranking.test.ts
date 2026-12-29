/** The map's ranking: the map's own biomethane, in the order of the public ranking page. */
import { municipalityProps } from '@/test/fixtures/municipality';
import { getMetricSpec } from '@/lib/mapMetrics';
import type { MunicipalityFeature } from '@/types/geospatial';
import { compareRanked } from './regionIndex';
import type { IndexEntry } from './municipalityIndex';
import { rankContext, rankMunicipalities } from './ranking';

const feature = (code: string, name: string, n4: Record<string, number | null>, population?: number) =>
  ({
    type: 'Feature',
    geometry: null,
    properties: municipalityProps({ ibge_code: code, name, population, ...n4 } as never),
  }) as unknown as MunicipalityFeature;
const served = (cane: number, cattle: number, rsu: number) => ({
  ch4_cp2b_n4_m3_year: cane + cattle + rsu,
  ch4_cp2b_n4_sugarcane_m3_year: cane,
  ch4_cp2b_n4_cattle_m3_year: cattle,
  ch4_cp2b_n4_rsu_m3_year: rsu,
});

const places = [
  feature('3500105', 'Beta', served(10, 0, 5)),
  feature('3500204', 'Alfa', served(80, 10, 0)),
  feature('3500303', 'Zeta', served(0, 0, 0), 900),
  feature('3500402', 'Ômega', served(0, 0, 0), 50_000),
  feature('3500501', 'Água', served(0, 0, 0), 900),
  feature('3500600', 'Sem dado', { ch4_cp2b_n4_m3_year: null }),
  feature('3100104', 'Mineira', served(500, 0, 0)),
];

it('orders one state by the value the map paints, ties sharing the position, and leaves out who has none', () => {
  const rows = rankMunicipalities(places, '35', 'total', 'real');
  expect(rows.map((r) => [r.position, r.name])).toEqual([[1, 'Alfa'], [2, 'Beta'], [3, 'Ômega'], [3, 'Água'], [3, 'Zeta']]);
  const spec = getMetricSpec('biomethane_m3');
  expect(rows[0].value).toBe(spec.rawValue(places[1].properties, { ...rankContext('total'), scenario: 'real' }).value);
});

it('gives the order of the ranking page', () => {
  const entries = places.slice(0, 5).map((f) => {
    const p = f.properties as unknown as Record<string, never>;
    const n4 = p.ch4_cp2b_n4_m3_year as number;
    const above = places.slice(0, 5).filter((g) => (g.properties as unknown as Record<string, number>).ch4_cp2b_n4_m3_year > n4).length;
    return { name: p.name, population: p.population ?? null, n4, rank: { position: 1 + above, of: 5 } } as unknown as IndexEntry;
  });
  expect(rankMunicipalities(places, '35', 'total', 'real').map((r) => r.name)).toEqual([...entries].sort(compareRanked).map((e) => e.name));
});

it('ranks by one origin', () => {
  expect(rankMunicipalities(places, '35', 'urban', 'real')[0]).toMatchObject({ name: 'Beta', position: 1 });
  expect(rankMunicipalities(places, '35', 'livestock', 'real')[0]).toMatchObject({ name: 'Alfa', position: 1 });
});

it('is empty where the state has no biomethane', () => {
  expect(rankMunicipalities([feature('3100104', 'Mineira', {})], '31', 'total', 'real')).toEqual([]);
});
