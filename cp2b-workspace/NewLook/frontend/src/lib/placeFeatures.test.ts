/** What a national layer keeps when the map is one state or region. */
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { placeFeatures } from './placeFeatures';

const box = (x0: number, y0: number, x1: number, y1: number): Polygon => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
const OUTLINES = [box(0, 0, 10, 10)];
const feature = (geometry: Feature['geometry'], uf: string | null): Feature => ({ type: 'Feature', properties: { uf }, geometry });
const cut = (...features: Feature[]) => placeFeatures({ type: 'FeatureCollection', features } as FeatureCollection, ['PR', 'SC'], OUTLINES).features;

describe('placeFeatures', () => {
  it('goes by the state a feature carries, wherever it is drawn', () => {
    const kept = cut(feature({ type: 'Point', coordinates: [50, 50] }, 'SC'), feature({ type: 'Point', coordinates: [5, 5] }, 'SP'));
    expect(kept.map((f) => f.properties?.uf)).toEqual(['SC']);
  });

  it('goes by the place where a feature carries no state', () => {
    expect(cut(feature({ type: 'Point', coordinates: [5, 5] }, null), feature({ type: 'MultiPoint', coordinates: [[50, 5]] }, null))).toHaveLength(1);
  });

  it('cuts a line that crosses the border, and leaves out the part outside', () => {
    const [line] = cut(feature({ type: 'LineString', coordinates: [[-10, 5], [20, 5]] }, null));
    const parts = (line.geometry as GeoJSON.MultiLineString).coordinates;
    expect(parts).toHaveLength(1);
    const xs = parts[0].map(([x]) => x);
    expect(Math.min(...xs)).toBeCloseTo(0, 1);
    expect(Math.max(...xs)).toBeCloseTo(10, 1);
  });

  it('keeps every piece of a line that comes back, and drops one that never enters', () => {
    const back = feature({ type: 'MultiLineString', coordinates: [[[5, 5], [15, 5], [15, 7], [5, 7]]] }, null);
    const away = feature({ type: 'LineString', coordinates: [[20, 0], [20, 10]] }, null);
    const kept = cut(back, away);
    expect(kept).toHaveLength(1);
    expect((kept[0].geometry as GeoJSON.MultiLineString).coordinates).toHaveLength(2);
  });
});
