/**
 * The bbp layer will share /map's MapContainer, so whatever it adds to the
 * host map must come off again: on unmount, and when the level changes under
 * it (the dots of the old level must not stay over the new outlines).
 *
 * Leaflet is replaced by a small fake that only records which layers sit on
 * the map, so the test reads what a host map would be left holding.
 */
import React from 'react'
import { render } from '@testing-library/react'
import BbpBiomassLayer, { type BbpBiomassLayerProps } from '../components/BbpBiomassLayer'
import type { GeometryResponse, MapResponse } from '../api/types'

interface FakeLayer {
  kind: string
  children: FakeLayer[]
  code?: string
  addTo: (target: unknown) => FakeLayer
  remove: () => FakeLayer
  [key: string]: unknown
}

const mockOnMap = new Set<FakeLayer>()
const mockMap = {
  addLayer: (l: FakeLayer) => mockOnMap.add(l),
  removeLayer: (l: FakeLayer) => mockOnMap.delete(l),
  hasLayer: (l: FakeLayer) => mockOnMap.has(l),
  on: jest.fn(),
  off: jest.fn(),
  getZoom: () => 4,
  fitBounds: jest.fn(),
  // The hover and selection outlines get their own pane above the units' canvas.
  getPane: (name: string) => mockPanes.get(name),
  createPane: (name: string) => {
    const pane = { style: {} as Record<string, string> }
    mockPanes.set(name, pane)
    return pane
  },
}
const mockPanes = new Map<string, { style: Record<string, string> }>()

jest.mock('react-leaflet', () => ({ useMap: () => mockMap }))
jest.mock('../api/queries', () => ({ useMunicipalityPoints: () => ({ data: undefined, error: null }) }))
jest.mock('leaflet', () => {
  const layer = (kind: string, extra: Record<string, unknown> = {}): FakeLayer => {
    const self: FakeLayer = {
      kind,
      children: [],
      ...extra,
      addTo(target: unknown) {
        if (target === mockMap) mockOnMap.add(self)
        else (target as FakeLayer).children.push(self)
        return self
      },
      remove() {
        mockOnMap.delete(self)
        return self
      },
      on: () => self,
      bindTooltip: () => self,
      setStyle: () => self,
      bringToFront: () => self,
    }
    return self
  }
  const L = {
    canvas: () => ({ kind: 'renderer' }),
    svg: () => ({ kind: 'renderer' }),
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    layerGroup: () => layer('group'),
    circleMarker: (center: unknown) => layer('dot', { center }),
    marker: () => layer('marker'),
    polyline: () => layer('line'),
    divIcon: () => ({}),
    control: { zoom: () => layer('zoom') },
    geoJSON: (data: { features?: { properties: { code: string } }[] }) => {
      const units = (data.features ?? []).map(f =>
        layer('unit', { feature: f, code: f.properties.code, getCenter: () => ({ lat: 0, lng: 0 }) })
      )
      return layer('geojson', {
        eachLayer: (fn: (l: FakeLayer) => void) => units.forEach(fn),
        getBounds: () => ({}),
      })
    },
  }
  return { __esModule: true, default: L, ...L }
})

const geometry = (level: 'rgint' | 'uf', codes: string[]): GeometryResponse =>
  ({
    release_id: 4,
    release_label: 'test',
    level,
    kind: 'outline',
    crs: 'EPSG:4674',
    type: 'FeatureCollection',
    features: codes.map(code => ({
      type: 'Feature',
      id: code,
      properties: { level, code },
      geometry: { type: 'Polygon', coordinates: [] },
    })),
  }) as GeometryResponse

const values = {
  release_id: 4,
  unit: 'ha',
  breaks: [1, 2, 3, 4],
  values: { '1101': 5, '1102': 5, RO: 5, AC: 5, AM: 5 },
} as unknown as MapResponse

const NONE_HIDDEN = new Set<never>()
const props = (over: Partial<BbpBiomassLayerProps> = {}): BbpBiomassLayerProps => ({
  frame: false,
  geometry: geometry('rgint', ['1101', '1102']),
  states: undefined,
  values,
  selected: null,
  hovered: null,
  display: 'dots',
  hidden: NONE_HIDDEN,
  insets: { left: 0, right: 0 },
  label: 'map',
  oceanLabel: 'ocean',
  gridLabel: () => '',
  tooltip: code => code,
  onSelect: jest.fn(),
  onHover: jest.fn(),
  ...over,
})

const dotsOnMap = () =>
  [...mockOnMap].filter(l => l.kind === 'group').flatMap(g => g.children.filter(c => c.kind === 'dot'))

beforeAll(() => {
  // jsdom has no User Timing marks; the layer only records timings with them.
  Object.assign(performance, { mark: jest.fn(), measure: jest.fn() })
})
beforeEach(() => mockOnMap.clear())

describe('BbpBiomassLayer', () => {
  it('draws one dot per unit with a value', () => {
    render(<BbpBiomassLayer {...props()} />)
    expect(dotsOnMap()).toHaveLength(2)
  })

  it('leaves nothing on the host map when it unmounts', () => {
    const { unmount } = render(
      <BbpBiomassLayer {...props({ states: geometry('uf', ['RO']), selected: '1101', hovered: '1102' })} />
    )
    expect(mockOnMap.size).toBeGreaterThan(0)
    unmount()
    expect([...mockOnMap].map(l => l.kind)).toEqual([])
  })

  it('redraws the dots for the new level when the geometry changes', () => {
    const { rerender } = render(<BbpBiomassLayer {...props()} />)
    rerender(<BbpBiomassLayer {...props({ geometry: geometry('uf', ['RO', 'AC', 'AM']) })} />)
    expect(dotsOnMap()).toHaveLength(3)
    expect([...mockOnMap].filter(l => l.kind === 'group')).toHaveLength(1)
  })
})
