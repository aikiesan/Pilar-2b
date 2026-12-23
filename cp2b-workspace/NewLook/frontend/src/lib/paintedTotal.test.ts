/** The Potencial tab's total: the sum of what the map paints, a missing value never counted as zero. */
import type { MunicipalityFeature } from '@/types/geospatial';
import { metricWithData, paintedTotal, residuesWithoutData } from './paintedTotal';

const at = (ibge_code: string, properties: Record<string, unknown>) =>
  ({ type: 'Feature', geometry: null, properties: { ibge_code, ...properties } }) as unknown as MunicipalityFeature;
const ctx = { biomassType: 'total' as const, selectedResidues: [], scenario: 'real' as const };

it('sums the municipalities that have a value and counts them', () => {
  const features = [at('3500105', { total_biomass_tons_year: 10 }), at('3500204', { total_biomass_tons_year: 0 }), at('3500303', { total_biomass_tons_year: null })];
  expect(paintedTotal(features, 'biomass_tons', ctx)).toEqual({ value: 10, counted: 2 });
});

it('has no total where no municipality has a value', () => {
  expect(paintedTotal([at('3100104', { total_biomass_tons_year: 5 })], 'biomethane_m3', ctx)).toEqual({ value: null, counted: 0 });
  expect(paintedTotal([], 'biomass_tons', ctx)).toEqual({ value: null, counted: 0 });
});

it('follows the residues chosen, as the map does', () => {
  const features = [at('3500105', { total_biomass_tons_year: 10, soybean_biomass_tons_year: 4, corn_biomass_tons_year: null })];
  expect(paintedTotal(features, 'biomass_tons', { ...ctx, selectedResidues: ['soybean', 'corn'] }).value).toBe(4);
});

it('names the residues without a value anywhere, for the metric', () => {
  const features = [at('3500105', { soybean_biomass_tons_year: 0, corn_biomass_tons_year: null }), at('3500204', { cattle_biomass_tons_year: 3 })];
  const missing = residuesWithoutData(features, 'biomass_tons', 'real');
  expect(missing.has('soybean')).toBe(false);
  expect(missing.has('cattle')).toBe(false);
  expect(missing.has('corn')).toBe(true);
});

it('calls no residue missing before the data came', () => {
  expect(residuesWithoutData([], 'biomass_tons', 'real').size).toBe(0);
});

describe('metricWithData', () => {
  const sp = [at('3509502', { rsu_biomass_tons_year: 5, urban_biomass_tons_year: 5, ch4_cp2b_n4_m3_year: 9, ch4_cp2b_n4_sewage_m3_year: 1, biogas_cp2b_n4_m3_year: 15, biogas_cp2b_n4_sewage_m3_year: 2 })];
  const mg = [at('3106200', { rsu_biomass_tons_year: 5, urban_biomass_tons_year: 5 })];
  const pick = (selectedResidues: string[]) => ({ biomassType: 'urban', selectedResidues, scenario: 'real' }) as Parameters<typeof metricWithData>[2];

  it('keeps the metric where the pick has a value of it, in both states', () => {
    expect(metricWithData(sp, 'biomass_tons', pick(['rsu', 'rpo', 'sewage']))).toBe('biomass_tons');
    expect(metricWithData(mg, 'biomass_tons', pick(['rsu']))).toBe('biomass_tons');
    expect(metricWithData(sp, 'biomethane_m3', pick(['sewage']))).toBe('biomethane_m3');
  });

  it('moves a pick with no biomass to the first of the four with data there', () => {
    expect(metricWithData(sp, 'biomass_tons', pick(['sewage']))).toBe('biogas_m3');
  });

  it('stays where no metric has data, and before the data came', () => {
    expect(metricWithData(mg, 'biomass_tons', pick(['sewage']))).toBe('biomass_tons');
    expect(metricWithData([], 'biomass_tons', pick(['sewage']))).toBe('biomass_tons');
  });
});
