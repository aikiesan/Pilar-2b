import type { MunicipalityCollection } from '@/types/geospatial';
import { isSaoPaulo } from '@/lib/mapScope';

/**
 * A cheap signature of which features a collection holds (count, first and
 * last code), for the GeoJSON layer's key. react-leaflet reads `data` only on
 * mount, so a new set of features must remount the layer: going from the SP
 * scope with the beta layer on (SP + MG) to the MG scope (MG only) otherwise
 * left the SP polygons drawn, and clickable, on the MG map.
 */
export function featureSetKey(data: MunicipalityCollection): string {
  const f = data.features;
  return `${f.length}:${f[0]?.properties?.ibge_code ?? ''}:${f[f.length - 1]?.properties?.ibge_code ?? ''}`;
}

/**
 * The features MunicipalityLayer draws. MapComponent has already cut the data
 * to the selected scope; this only drops the non-SP polygons in the SP scope
 * while the national beta layer is off, because a polygon hidden by style
 * still hit-tests. In the MG scope (`paintBetaData`) MG is the scope itself,
 * so nothing is dropped: dropping it left the MG map empty with the beta
 * layer off.
 */
export function scopeLayerFeatures(
  data: MunicipalityCollection,
  opts: { showNationalBeta: boolean; paintBetaData: boolean }
): MunicipalityCollection {
  if (opts.showNationalBeta || opts.paintBetaData) return data;
  return {
    ...data,
    features: data.features.filter((f) => isSaoPaulo(f.properties?.ibge_code)),
  } as MunicipalityCollection;
}
