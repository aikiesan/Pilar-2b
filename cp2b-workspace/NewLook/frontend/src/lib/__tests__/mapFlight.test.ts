/**
 * Real Leaflet, no mocks: a flight whose frames were starved (the browser was
 * busy building 5,571 municipalities) must still leave markers and tiles where
 * the paths are.
 */
import type * as Leaflet from 'leaflet';
import { flyMapTo, flyMapToBounds } from '../mapFlight';

// jest.config maps 'leaflet' to a mock; this fault lives in Leaflet's own events.
const L = jest.requireActual<typeof Leaflet>('leaflet/dist/leaflet-src.js');

// jsdom reports no 3D transforms, and Leaflet then jumps instead of flying, unlike any browser.
beforeAll(() => {
  (L.Browser as { any3d: boolean }).any3d = true;
});

function makeMap() {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: 1000 });
  Object.defineProperty(el, 'clientHeight', { value: 600 });
  document.body.appendChild(el);
  const map = L.map(el, { zoomSnap: 0.1, zoomAnimation: false }).setView([-14, -54], 4);
  const marker = L.marker([-23.5, -46.6]).addTo(map);
  // How far the marker is drawn from where the map says its place is.
  const drift = () => {
    const drawn = (marker.getElement() as HTMLElement & { _leaflet_pos: Leaflet.Point })._leaflet_pos;
    return drawn.distanceTo(map.latLngToLayerPoint(marker.getLatLng()));
  };
  return { map, drift };
}

/** One frame at the start, then nothing until long after the flight's end. */
async function starve(run: () => void) {
  let now = 1_000_000;
  const clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
  run();
  now += 5_000;
  await new Promise((resolve) => setTimeout(resolve, 120));
  clock.mockRestore();
}

const beside = (map: Leaflet.Map, zoom: number) =>
  map.unproject(map.project([-14, -54], zoom).subtract([172, 0]), zoom);

describe('flyMapTo', () => {
  it('shows the fault it guards against: Leaflet alone leaves the marker behind', async () => {
    const { map, drift } = makeMap();
    await starve(() => map.flyTo(beside(map, 4), 4, { duration: 0.6 }));
    expect(drift()).toBeGreaterThan(150);
  });

  it.each([4, 6])('keeps markers with the map when the frames are starved, to zoom %s', async (zoom) => {
    const { map, drift } = makeMap();
    const goal = beside(map, zoom);
    await starve(() => flyMapTo(map, goal, zoom, 0.05));
    expect(drift()).toBeLessThan(2);
    expect(map.getZoom()).toBe(zoom);
    expect(map.project(map.getCenter()).distanceTo(map.project(goal))).toBeLessThan(2);
  });
});

// Zooms are fractional (zoomSnap 0.1), so two that should be equal can differ in the last digit.
it.each([4.3, 4.3 + 1e-15, 4.3 - 1e-9])('keeps markers with the map from zoom 4.3 to %s', async (zoom) => {
  const { map, drift } = makeMap();
  map.setView([-14, -54], 4.3, { animate: false });
  await starve(() => flyMapTo(map, beside(map, 4.3), zoom, 0.05));
  expect(drift()).toBeLessThan(2);
});

describe('flyMapToBounds', () => {
  const framing = { paddingTopLeft: [60, 20] as [number, number], paddingBottomRight: [20, 40] as [number, number], maxZoom: 9 };
  const around = (lat: number, lng: number, by: number) => L.latLngBounds([lat - by, lng - by], [lat + by, lng + by]);
  const wanted = (map: Leaflet.Map, bounds: Leaflet.LatLngBounds) => Math.min(9, map.getBoundsZoom(bounds, false, L.point(80, 60)));

  it.each([
    ['at the zoom it has', 3],
    ['at another zoom', 1],
    ['held at the widest zoom allowed', 0.01],
  ])('frames a place when the frames are starved: %s', async (name, by) => {
    const { map, drift } = makeMap();
    const bounds = around(-15, -52, by);
    const zoom = wanted(map, bounds);
    if (name === 'at the zoom it has') map.setView([-14, -54], zoom, { animate: false });
    await starve(() => flyMapToBounds(map, bounds, framing, 0.05));
    expect(drift()).toBeLessThan(2);
    expect(map.getZoom()).toBeCloseTo(zoom, 6);
    expect(map.getBounds().contains(bounds)).toBe(true);
  });
});
