import { plantedForestMap, quintileBreaks } from './plantedForest';

const response = {
  available: true as const,
  source: 'MapBiomas Collection 11',
  unit: 'ha' as const,
  year: 2025,
  years: [2024, 2025],
  groups: ['forest', 'silviculture'] as never,
  data: { '3500105': [9, 10], '3500204': [9, 20], '3500303': [9, 30], '3500402': [9, 40], '3500501': [9, 50], '3500600': [9, 0], '3100104': [9, 999] },
};

describe('planted forest', () => {
  it('cuts quintiles as the API does (statistics.quantiles, inclusive), over the positive values', () => {
    expect(quintileBreaks([10, 20, 30, 40, 50, 0, null])).toEqual([18, 26, 34, 42]);
    expect(quintileBreaks([1, 2, 3, 4])).toBeNull();
  });

  it('keeps the planted hectares of one state, with that state’s classes', () => {
    const map = plantedForestMap(response, 'SP')!;
    expect(map.values).toEqual({ '3500105': 10, '3500204': 20, '3500303': 30, '3500402': 40, '3500501': 50, '3500600': 0 });
    expect(map.breaks).toEqual([18, 26, 34, 42]);
    expect(map).toMatchObject({ unit: 'ha', year: 2025, years: [2024, 2025], source: 'mapbiomas', counts: { with_value: 5, total: 6 } });
  });

  it('is nothing while the table is not loaded', () => {
    expect(plantedForestMap({ available: false }, 'SP')).toBeUndefined();
  });
});
