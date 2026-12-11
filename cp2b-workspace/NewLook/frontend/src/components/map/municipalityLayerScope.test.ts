import type { MunicipalityCollection } from '@/types/geospatial';
import { featureSetKey, scopeLayerFeatures } from './municipalityLayerScope';

const feature = (ibge_code: string) => ({
  type: 'Feature',
  properties: { ibge_code, name: ibge_code },
  geometry: { type: 'Polygon', coordinates: [] },
});

// São Paulo, Belo Horizonte (MG) and Curitiba (PR).
const data = {
  type: 'FeatureCollection',
  features: [feature('3550308'), feature('3106200'), feature('4106902')],
} as unknown as MunicipalityCollection;

const codes = (c: MunicipalityCollection) => c.features.map((f) => f.properties.ibge_code);

describe('scopeLayerFeatures', () => {
  it('keeps only SP when the beta layer is off and the scope is SP', () => {
    expect(codes(scopeLayerFeatures(data, { showNationalBeta: false, paintBetaData: false }))).toEqual(['3550308']);
  });

  it('keeps MG in the MG scope with the beta layer off', () => {
    // MapComponent has already cut the data to the MG scope; the layer must not drop it again.
    expect(scopeLayerFeatures(data, { showNationalBeta: false, paintBetaData: true })).toBe(data);
  });

  it('keeps everything when the beta layer is on', () => {
    expect(scopeLayerFeatures(data, { showNationalBeta: true, paintBetaData: false })).toBe(data);
  });
});

describe('featureSetKey', () => {
  // react-leaflet's GeoJSON reads `data` only on mount, so the layer's key must change
  // whenever the set of features does: SP scope with the beta layer on (SP + MG) to the
  // MG scope (MG only) otherwise left the SP polygons drawn, and clickable, on the MG map.
  const spAndMg = { ...data, features: data.features.slice(0, 2) } as MunicipalityCollection;
  const mgOnly = { ...data, features: data.features.slice(1, 2) } as MunicipalityCollection;

  it('changes when the scope swaps the features', () => {
    expect(featureSetKey(spAndMg)).not.toBe(featureSetKey(mgOnly));
  });

  it('stays the same for the same features in a new object', () => {
    expect(featureSetKey({ ...spAndMg, features: [...spAndMg.features] } as MunicipalityCollection)).toBe(featureSetKey(spAndMg));
  });
});
