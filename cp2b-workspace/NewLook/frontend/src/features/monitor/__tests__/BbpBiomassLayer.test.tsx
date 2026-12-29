/**
 * The bbp layer will share /map's MapContainer, so whatever it adds to the
 * host map must come off again: on unmount, and when the level changes under
 * it (the dots of the old level must not stay over the new outlines).
 *
 * Leaflet is replaced by a small fake that records which layers sit on the
 * map (renderers included: a path drawn with a renderer adds it to the map, as
 * Leaflet does), the options each GeoJSON layer was built with, and the order
 * of bringToFront calls, so the test reads what a host map would be left
 * holding and where each layer draws.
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

const mockOnMap = new Set<unknown>()
const mockFront: string[] = []
const mockMap = {
  addLayer: (l: unknown) => mockOnMap.add(l),
  removeLayer: (l: unknown) => mockOnMap.delete(l),
  hasLayer: (l: unknown) => mockOnMap.has(l),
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
        // Leaflet adds a path's renderer to the map the first time the path draws, and never removes it.
        const renderer = (self.options as { renderer?: unknown } | undefined)?.renderer
        if (renderer) mockOnMap.add(renderer)
        return self
      },
      remove() {
        mockOnMap.delete(self)
        return self
      },
      on: () => self,
      bindTooltip: () => self,
      setStyle: (style: unknown) => {
        self.style = style
        return self
      },
      bringToFront: () => {
        mockFront.push(self.kind)
        return self
      },
    }
    return self
  }
  const L = {
    canvas: (options: unknown) => ({ kind: 'canvas', options }),
    svg: (options: unknown) => ({ kind: 'svg', options }),
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    layerGroup: () => layer('group'),
    circleMarker: (center: unknown, options: unknown) => layer('dot', { center, options }),
    marker: () => layer('marker'),
    polyline: (_: unknown, options: unknown) => layer('line', { options }),
    divIcon: () => ({}),
    control: { zoom: () => layer('zoom') },
    geoJSON: (data: { features?: { properties: { code: string; level?: string } }[] }, options: unknown) => {
      const units = (data.features ?? []).map(f =>
        layer('unit', { feature: f, code: f.properties.code, getCenter: () => ({ lat: 0, lng: 0 }) })
      )
      return layer('geojson', {
        options,
        level: data.features?.[0]?.properties.level,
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
    release_version: '0.1.0',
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
  ([...mockOnMap] as FakeLayer[]).filter(l => l.kind === 'group').flatMap(g => g.children.filter(c => c.kind === 'dot'))

beforeAll(() => {
  // jsdom has no User Timing marks; the layer only records timings with them.
  Object.assign(performance, { mark: jest.fn(), measure: jest.fn() })
})
beforeEach(() => {
  mockOnMap.clear()
  mockPanes.clear()
  mockFront.length = 0
})

const layersOnMap = () => [...mockOnMap] as FakeLayer[]
const optionsOf = (l: FakeLayer) => l.options as { renderer?: { kind: string }; pane?: string }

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
    expect(([...mockOnMap] as FakeLayer[]).map(l => l.kind)).toEqual([])
  })

  it('restyles the units when the opacity changes, without drawing them again', () => {
    const same = geometry('rgint', ['1101', '1102'])
    const { rerender } = render(<BbpBiomassLayer {...props({ display: 'fill', opacity: 0.55, geometry: same })} />)
    const units = layersOnMap().find(l => l.kind === 'geojson')!
    const fillOpacity = () =>
      (units as unknown as { style: (f: unknown) => { fillOpacity: number } }).style({ properties: { code: '1101' } }).fillOpacity
    expect(fillOpacity()).toBe(0.55)
    rerender(<BbpBiomassLayer {...props({ display: 'fill', opacity: 0.2, geometry: same })} />)
    expect(layersOnMap().find(l => l.kind === 'geojson')).toBe(units)
    expect(fillOpacity()).toBe(0.2)
  })

  it('redraws the dots for the new level when the geometry changes', () => {
    const { rerender } = render(<BbpBiomassLayer {...props()} />)
    rerender(<BbpBiomassLayer {...props({ geometry: geometry('uf', ['RO', 'AC', 'AM']) })} />)
    expect(dotsOnMap()).toHaveLength(3)
    expect(([...mockOnMap] as FakeLayer[]).filter(l => l.kind === 'group')).toHaveLength(1)
  })

  it('draws the units on the canvas and the hover and selection outlines on their own SVG pane', () => {
    render(<BbpBiomassLayer {...props({ display: 'fill', selected: '1101', hovered: '1102' })} />)
    const units = layersOnMap().find(l => l.kind === 'geojson' && l.level === 'rgint')
    expect(optionsOf(units!).renderer?.kind).toBe('canvas')
    // The hover outline sits on the map; the selection's sits in its group, with the centre node.
    const everything = layersOnMap().flatMap(l => [l, ...(l.children ?? [])])
    const outlines = everything.filter(l => l.kind === 'geojson' && optionsOf(l)?.pane === 'bbpOutline')
    expect(outlines).toHaveLength(2)
    for (const o of outlines) expect(optionsOf(o).renderer?.kind).toBe('svg')
    expect(mockPanes.get('bbpOutline')?.style).toMatchObject({ zIndex: '450', pointerEvents: 'none' })
  })

  it('puts the state lines back on top when the level changes', () => {
    const states = geometry('uf', ['RO'])
    const { rerender } = render(<BbpBiomassLayer {...props({ display: 'fill', states })} />)
    mockFront.length = 0
    rerender(<BbpBiomassLayer {...props({ display: 'fill', states, geometry: geometry('uf', ['RO', 'AC', 'AM']) })} />)
    expect(mockFront).toEqual(['geojson'])
  })

  it('takes its own renderers off the host map when it unmounts', () => {
    const { unmount } = render(<BbpBiomassLayer {...props({ display: 'fill', hovered: '1102' })} />)
    expect([...mockOnMap].some(l => (l as { kind: string }).kind === 'svg')).toBe(true)
    expect([...mockOnMap].some(l => (l as { kind: string }).kind === 'canvas')).toBe(true)
    unmount()
    expect([...mockOnMap]).toEqual([])
  })
})
