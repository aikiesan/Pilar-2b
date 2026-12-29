/**
 * Leaflet's flights, safe on a busy page.
 *
 * `map.flyTo` moves tiles and markers on `zoom` events, and its last step fires
 * one only when the zoom changes. A flight that ends at the zoom it started
 * from depends on its in-between frames for that; when the browser is busy
 * (building 5,571 municipalities) those frames never run, and the tiles and the
 * labels stay where the map was while the shapes are drawn where it is. At the
 * same zoom these helpers pan instead: a pan moves the whole map as one.
 */
import type L from 'leaflet';

/** Flies to a place in `duration` seconds; at the zoom the map already has, pans there. */
export function flyMapTo(map: L.Map, goal: L.LatLngExpression, zoom: number, duration: number): void {
  if (typeof map.getZoom === 'function' && map.getZoom() === zoom) map.setView(goal, zoom, { animate: true, duration });
  else map.flyTo(goal, zoom, { duration });
}

interface Framing {
  paddingTopLeft: [number, number];
  paddingBottomRight: [number, number];
  maxZoom: number;
}

/** The same for a set of bounds. */
export function flyMapToBounds(map: L.Map, bounds: L.LatLngBounds, framing: Framing, duration: number): void {
  if (typeof map.getZoom === 'function' && typeof map.getBoundsZoom === 'function') {
    const [left, top] = framing.paddingTopLeft;
    const [right, bottom] = framing.paddingBottomRight;
    const padding = [left + right, top + bottom] as unknown as L.Point;
    const zoom = Math.min(framing.maxZoom, map.getBoundsZoom(bounds, false, padding));
    if (zoom === map.getZoom()) {
      map.fitBounds(bounds, { ...framing, animate: true, duration });
      return;
    }
  }
  map.flyToBounds(bounds, { ...framing, duration });
}
