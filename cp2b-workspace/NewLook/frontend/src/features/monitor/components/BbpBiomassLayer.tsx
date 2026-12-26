'use client'

/**
 * The bbp biomass layer: Brazil by municipality (or intermediate region, or
 * state) on Leaflet's canvas renderer. It uses only `useMap()`, so it runs
 * inside any react-leaflet MapContainer: the Monitor's sandbox page
 * (MonitorMap) today, /map later. The host applies BBP_LAYER_CLASS to its
 * container for the callout and grid label styles.
 *
 * The release's geometry is drawn once per level; each change of crop,
 * quantity, source, year, display or hidden classes only restyles it
 * (lib/mapStyle.ts). Coordinates are EPSG:4674 (SIRGAS 2000) lon/lat, drawn
 * as is: the offset from WGS84 is under a metre (contract v0.4).
 *
 * With `frame` (the default) it also draws the plate's own frame: zoom
 * buttons, the fit to Brazil, a dashed 5° graticule labelled at the edge and
 * the ocean's name. A host with its own controls and view turns it off.
 *
 * Timings go to the Performance API as `monitor:units` (first draw) and
 * `monitor:restyle`, so a review can read them without extra code.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useMap } from 'react-leaflet'
import { clampRight } from '@/lib/mapFraming'
import L from 'leaflet'
import type { GeometryFeature, GeometryResponse, MapResponse } from '../api/types'
import type { ClassKey } from '../lib/classes'
import { INK } from '../lib/classes'
import { GRID, dotStyle, polygonStyle, type Display } from '../lib/mapStyle'
import { useRendererCleanup } from '@/components/map/useRendererCleanup'
import { useMunicipalityPoints } from '../api/queries'

export const BRAZIL: L.LatLngBoundsExpression = [
  [-33.8, -74],
  [5.3, -34.7],
]
/** Reference cities labelled at national zoom: Brasília, São Paulo, Manaus, Recife, Porto Alegre. */
export const REFERENCE_CITIES = ['5300108', '3550308', '1302603', '2611606', '4314902'] as const

export interface BbpBiomassLayerProps {
  /** Draw the plate's own zoom buttons, Brazil fit, graticule and ocean label (default true). */
  frame?: boolean
  geometry: GeometryResponse | undefined
  states: GeometryResponse | undefined
  values: MapResponse | undefined
  selected: string | null
  hovered: string | null
  display: Display
  hidden: ReadonlySet<ClassKey>
  /**
   * Space the floating cards take, so fits keep the country and the picked unit clear of them:
   * `left` and `right` in px; `top` (px, the host's control row) and `bottomShare` (the share of
   * the map's height a phone sheet covers) only for the fit to a picked unit.
   */
  insets: { left: number; right: number; top?: number; bottomShare?: number }
  label: string
  oceanLabel: string
  gridLabel: (value: number, axis: 'lat' | 'lon') => string
  tooltip: (code: string) => string
  /**
   * A click on a unit, with its DOM event. The click reaches the map too, after this, with the same
   * event: a host that minimises a window on an empty-map click compares the two (as /map does).
   */
  onSelect: (code: string, domEvent?: Event) => void
  onHover: (code: string | null) => void
  /**
   * The fill of each unit, when the host paints with its own colours: /map uses São
   * Paulo's palette (lib/cropClasses). Absent, the Monitor's own classes (mapStyle.ts).
   */
  fillFor?: (code: string) => string
  /** How strongly the units cover the basemap (0-1); absent, they are solid. */
  opacity?: number
}

/** The pane of the hover and selection outlines: above the units' canvas (overlayPane, 400), below markers. */
const OUTLINE_PANE = 'bbpOutline'

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function measureAfterPaint(name: string) {
  const start = `${name}:start`
  performance.mark(start)
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      try {
        performance.measure(name, start)
      } catch {
        // the mark was cleared; nothing to record
      }
    })
  )
}

export default function BbpBiomassLayer(props: BbpBiomassLayerProps) {
  const map = useMap()
  const renderer = useMemo(() => L.canvas({ padding: 0.2, tolerance: 2 }), [])
  useRendererCleanup(map, renderer)
  // Hover and selection outlines get their own SVG renderer in a pane above the canvas: adding or
  // removing one then touches one <path>, instead of redrawing every unit on the shared canvas.
  const outlineRenderer = useMemo(() => {
    if (!map.getPane(OUTLINE_PANE)) {
      const pane = map.createPane(OUTLINE_PANE)
      pane.style.zIndex = '450'
      pane.style.pointerEvents = 'none'
    }
    return L.svg({ pane: OUTLINE_PANE })
  }, [map])
  useRendererCleanup(map, outlineRenderer)
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })
  const units = useRef<L.GeoJSON | null>(null)
  const statesLayer = useRef<L.GeoJSON | null>(null)
  // One lookup per hover or pick instead of a scan of every feature.
  const featuresByCode = useMemo(() => {
    const byCode = new Map<string, GeometryFeature>()
    props.geometry?.features.forEach(f => byCode.set(f.properties.code, f))
    return byCode
  }, [props.geometry])
  const centers = useRef(new Map<string, L.LatLng>())
  const thin = props.geometry?.level === 'municipality' ? 0.3 : 0.8
  const frame = props.frame !== false

  // Dots at municipality level sit on the API's point-on-surface (always inside the outline). Other
  // levels, or a failed request, fall back to Leaflet's polygon centre, which can fall outside a
  // concave unit. Nothing is computed here beyond reading the coordinates.
  const wantPoints = props.display === 'dots' && props.geometry?.level === 'municipality'
  const points = useMunicipalityPoints(props.geometry?.release_id ?? null, wantPoints)
  const anchors = useMemo(() => {
    const byCode = new Map<string, L.LatLng>()
    points.data?.features.forEach(f => byCode.set(f.properties.code, L.latLng(f.geometry.coordinates[1], f.geometry.coordinates[0])))
    return byCode
  }, [points.data])
  const pointsPending = wantPoints && !points.data && !points.error

  // Zoom buttons at the top left, beside the control card (the site's own floating widgets sit at the bottom corners).
  useEffect(() => {
    if (!frame) return
    const zoom = L.control.zoom({ position: 'topleft' }).addTo(map)
    return () => {
      zoom.remove()
    }
  }, [map, frame])

  // Fit Brazil once, clear of the floating cards.
  useEffect(() => {
    if (!frame) return
    map.fitBounds(BRAZIL, {
      paddingTopLeft: [props.insets.left + 8, 8],
      paddingBottomRight: [props.insets.right + 8, 8],
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  // The board grid: a dashed 5° graticule (not a data boundary) with labels at the edge, and the ocean's name.
  useEffect(() => {
    if (!frame) return
    const group = L.layerGroup()
    for (let lat = -30; lat <= 5; lat += 5) {
      L.polyline([[lat, -75], [lat, -30]], { ...GRID, renderer, interactive: false }).addTo(group)
      L.marker([lat, -74.6], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'monitor-grid-label', html: latest.current.gridLabel(lat, 'lat'), iconSize: [40, 12], iconAnchor: [0, 6] }),
      }).addTo(group)
    }
    for (let lon = -70; lon <= -35; lon += 5) {
      L.polyline([[-35, lon], [6, lon]], { ...GRID, renderer, interactive: false }).addTo(group)
      L.marker([5.9, lon], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'monitor-grid-label', html: latest.current.gridLabel(lon, 'lon'), iconSize: [40, 12], iconAnchor: [20, 6] }),
      }).addTo(group)
    }
    L.marker([-21, -33.5], {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: 'monitor-ocean-label', html: latest.current.oceanLabel, iconSize: [120, 16], iconAnchor: [60, 8] }),
    }).addTo(group)
    group.addTo(map)
    return () => {
      group.remove()
    }
  }, [map, renderer, props.oceanLabel, frame])

  // The units of the level: built when the geometry changes, never per value change.
  useEffect(() => {
    const geometry = props.geometry
    if (!geometry) return
    measureAfterPaint('monitor:units')
    const layer = L.geoJSON(geometry as unknown as GeoJSON.GeoJsonObject, {
      renderer,
      style: feature => {
        const p = latest.current
        return polygonStyle(p.values, (feature as GeometryFeature).properties.code, {
          thin,
          display: p.display,
          hidden: p.hidden,
          fillFor: p.fillFor,
          opacity: p.opacity,
        })
      },
      onEachFeature: (feature, path) => {
        const code = (feature as GeometryFeature).properties.code
        path.on('click', (e: L.LeafletMouseEvent) => latest.current.onSelect(code, e.originalEvent))
        path.on('mouseover', () => latest.current.onHover(code))
        path.on('mouseout', () => latest.current.onHover(null))
        path.bindTooltip(() => latest.current.tooltip(code), { sticky: true, direction: 'top', offset: [0, -8], className: 'monitor-callout' })
      },
    } as L.GeoJSONOptions)
    layer.addTo(map)
    units.current = layer
    // The canvas paints in the order layers arrive: rebuilt for a new level, the units
    // would cover the state lines, so the lines go back on top.
    statesLayer.current?.bringToFront()
    const next = new Map<string, L.LatLng>()
    layer.eachLayer(l => {
      const code = ((l as L.Polygon).feature as unknown as GeometryFeature).properties.code
      next.set(code, (l as L.Polygon).getCenter())
    })
    centers.current = next
    return () => {
      layer.remove()
      units.current = null
    }
  }, [map, renderer, props.geometry, thin])

  // Restyle on every new /map answer, display mode, hidden classes or level; redraw the dots.
  // The dots come off in the cleanup, so neither an unmount (the layer may sit in /map's shared
  // MapContainer) nor a new level leaves the old dots on the host map. The geometry is a
  // dependency because the units effect above rebuilds `units` and `centers` when it changes.
  useEffect(() => {
    const layer = units.current
    if (!layer) return
    measureAfterPaint('monitor:restyle')
    layer.setStyle(feature =>
      polygonStyle(props.values, (feature as unknown as GeometryFeature).properties.code, {
        thin,
        display: props.display,
        hidden: props.hidden,
        fillFor: props.fillFor,
        opacity: props.opacity,
      })
    )
    // While the points load, draw no dots rather than dots that jump when they arrive.
    if (props.display !== 'dots' || !props.values || pointsPending) return
    const group = L.layerGroup()
    centers.current.forEach((center, code) => {
      const style = dotStyle(props.values, code, props.hidden)
      if (!style) return
      const dot = L.circleMarker(anchors.get(code) ?? center, { ...style, renderer })
      dot.on('click', (e: L.LeafletMouseEvent) => latest.current.onSelect(code, e.originalEvent))
      dot.on('mouseover', () => latest.current.onHover(code))
      dot.on('mouseout', () => latest.current.onHover(null))
      dot.bindTooltip(() => latest.current.tooltip(code), { direction: 'top', offset: [0, -6], className: 'monitor-callout' })
      dot.addTo(group)
    })
    group.addTo(map)
    return () => {
      group.remove()
    }
  }, [map, renderer, props.geometry, props.values, props.display, props.hidden, props.fillFor, props.opacity, thin, anchors, pointsPending])

  // State lines on top, for orientation (ink hairline).
  useEffect(() => {
    if (!props.states) return
    const layer = L.geoJSON(props.states as unknown as GeoJSON.GeoJsonObject, {
      renderer,
      interactive: false,
      style: { fill: false, color: INK, weight: 0.9, opacity: 0.7 },
    } as L.GeoJSONOptions).addTo(map)
    statesLayer.current = layer
    return () => {
      layer.remove()
      statesLayer.current = null
    }
  }, [map, renderer, props.states])

  // Reference cities: callout labels at national zoom, municipality level only.
  useEffect(() => {
    if (props.geometry?.level !== 'municipality') return
    const group = L.layerGroup()
    for (const code of REFERENCE_CITIES) {
      const feature = featuresByCode.get(code)
      const center = centers.current.get(code)
      if (!feature || !center) continue
      L.circleMarker(center, { renderer, radius: 2.5, color: INK, weight: 1, fillColor: '#FFFFFF', fillOpacity: 1, interactive: false })
        .bindTooltip(feature.properties.name ?? code, { permanent: true, direction: 'right', offset: [6, 0], className: 'monitor-callout monitor-callout-city' })
        .addTo(group)
    }
    const toggle = () => (map.getZoom() <= 6 ? group.addTo(map) : group.remove())
    toggle()
    map.on('zoomend', toggle)
    return () => {
      map.off('zoomend', toggle)
      group.remove()
    }
  }, [map, renderer, props.geometry, featuresByCode])

  // The selected unit: thick solid ink outline, a translucent node at its centre, its name in a callout.
  useEffect(() => {
    const feature = props.selected ? featuresByCode.get(props.selected) : undefined
    if (!feature || !props.selected) return
    const group = L.layerGroup()
    const outline = L.geoJSON(feature as unknown as GeoJSON.GeoJsonObject, {
      renderer: outlineRenderer,
      pane: OUTLINE_PANE,
      interactive: false,
      style: { fill: false, color: INK, weight: 3 },
    } as L.GeoJSONOptions).addTo(group)
    const center = centers.current.get(props.selected)
    if (center) {
      L.circleMarker(center, { renderer, radius: 12, stroke: false, fillColor: INK, fillOpacity: 0.15, interactive: false })
        .bindTooltip(feature.properties.name ?? props.selected, { permanent: true, direction: 'right', offset: [12, 0], className: 'monitor-callout' })
        .addTo(group)
    }
    group.addTo(map)
    const wide = props.insets.left > 0 || props.insets.right > 0
    const { x: width, y: height } = typeof map.getSize === 'function' ? map.getSize() : { x: Infinity, y: 0 }
    map.fitBounds(outline.getBounds(), {
      maxZoom: Math.max(map.getZoom(), 6),
      paddingTopLeft: [props.insets.left + 24, (props.insets.top ?? 0) + 24],
      paddingBottomRight: [clampRight(props.insets.right + 24, props.insets.left + 24, width), Math.round(height * (props.insets.bottomShare ?? 0)) + 24],
      animate: wide && !reducedMotion(),
    })
    return () => {
      group.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, renderer, outlineRenderer, props.selected, featuresByCode])

  // Hover: a thin solid ink outline (dashes are kept for non-data boundaries).
  useEffect(() => {
    const feature = props.hovered ? featuresByCode.get(props.hovered) : undefined
    if (!feature) return
    const layer = L.geoJSON(feature as unknown as GeoJSON.GeoJsonObject, {
      renderer: outlineRenderer,
      pane: OUTLINE_PANE,
      interactive: false,
      style: { fill: false, color: INK, weight: 1.5 },
    } as L.GeoJSONOptions).addTo(map)
    return () => {
      layer.remove()
    }
  }, [map, outlineRenderer, props.hovered, featuresByCode])

  return null
}

/** Styles for the layer's callouts, grid labels and Leaflet bars; the host puts them on its map container. */
export const BBP_LAYER_CLASS = [
  '[&_.leaflet-bar]:overflow-hidden [&_.leaflet-bar]:rounded-lg [&_.leaflet-bar]:border [&_.leaflet-bar]:border-line',
  '[&_.leaflet-bar_a]:text-ink',
  '[&_.monitor-callout]:rounded-md [&_.monitor-callout]:border [&_.monitor-callout]:border-line [&_.monitor-callout]:bg-paper [&_.monitor-callout]:px-1.5 [&_.monitor-callout]:py-0.5 [&_.monitor-callout]:text-xs [&_.monitor-callout]:text-ink [&_.monitor-callout]:shadow-none',
  '[&_.monitor-grid-label]:font-mono [&_.monitor-grid-label]:text-[11px] [&_.monitor-grid-label]:text-ink-muted',
  '[&_.monitor-ocean-label]:text-center [&_.monitor-ocean-label]:text-[11px] [&_.monitor-ocean-label]:italic [&_.monitor-ocean-label]:text-ink-muted',
].join(' ')
