/**
 * What a national layer keeps when the map is one state or region. A feature
 * that carries its state goes by it; one that does not (the transport
 * pipelines cross borders) goes by where it is, and a line is cut at the
 * border, so nothing is drawn outside the place.
 */
import type { Feature, Geometry, Position } from 'geojson';
import { geometryContains } from '@/lib/dotDensity';

export interface PlaceOutline {
  /** The states' letters. */
  ufs: readonly string[];
  /** Their outlines, for what carries no state. */
  outlines: readonly (Geometry | null | undefined)[];
}

/** About 2 km: how finely a line is walked to find where it crosses. */
const STEP = 0.02;

function piecesInside(line: Position[], inside: (at: Position) => boolean): Position[][] {
  const pieces: Position[][] = [];
  let piece: Position[] = [];
  const end = () => {
    if (piece.length > 1) pieces.push(piece);
    piece = [];
  };
  let last: Position | null = null;
  const visit = (at: Position, corner: boolean) => {
    if (inside(at)) {
      // Only the line's own corners and the points where it crosses are kept.
      if (corner || piece.length === 0) piece.push(at);
      last = at;
    } else {
      if (last && piece.length > 0 && piece[piece.length - 1] !== last) piece.push(last);
      last = null;
      end();
    }
  };
  line.forEach((to, i) => {
    if (i > 0) {
      const from = line[i - 1];
      const steps = Math.floor(Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])) / STEP);
      for (let k = 1; k < steps; k++) visit([from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps], false);
    }
    visit(to, true);
  });
  end();
  return pieces;
}

function cutGeometry(geometry: Geometry | null, inside: (at: Position) => boolean): Geometry | null {
  if (!geometry) return null;
  if (geometry.type === 'Point') return inside(geometry.coordinates) ? geometry : null;
  if (geometry.type === 'MultiPoint') {
    const coordinates = geometry.coordinates.filter(inside);
    return coordinates.length > 0 ? { ...geometry, coordinates } : null;
  }
  if (geometry.type === 'LineString' || geometry.type === 'MultiLineString') {
    const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
    const coordinates = lines.flatMap((line) => piecesInside(line, inside));
    return coordinates.length > 0 ? { type: 'MultiLineString', coordinates } : null;
  }
  return geometry;
}

export function placeFeatures<C extends { features: Feature[] }>(data: C, ufs: readonly string[], outlines: PlaceOutline['outlines'] = []): C {
  const inside = ([lng, lat]: Position) => outlines.some((outline) => geometryContains(outline, lng, lat));
  return {
    ...data,
    features: data.features.flatMap((feature) => {
      const uf = feature.properties?.uf;
      if (uf) return ufs.includes(uf) ? [feature] : [];
      const geometry = cutGeometry(feature.geometry, inside);
      return geometry ? [{ ...feature, geometry }] : [];
    }),
  };
}

