'use client'

/**
 * Plate 1: Brazil by municipality (or intermediate region, or state) on
 * Leaflet's canvas renderer. The release's geometry is drawn once per level;
 * each change of crop, quantity, source or year only restyles it from the
 * /map values. Measured in the skin mock (R13): first render ~150 ms, restyle
 * ~50–70 ms for 5,571 polygons. Loaded with next/dynamic, never on the server.
 *
 * Coordinates are EPSG:4674 (SIRGAS 2000) lon/lat, drawn as is: the offset
 * from WGS84 is under a metre (contract v0.4). No basemap: the outlines and
 * the state lines are the whole picture, as on an atlas plate.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { MapContainer, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { GeometryFeature, GeometryResponse, MapResponse } from '../api/types'
import { CLASS_COLOR, DRAWN_EDGE, INK, classFor } from '../lib/classes'
import { useRendererCleanup } from '@/components/map/useRendererCleanup'

const BRAZIL: L.LatLngBoundsExpression = [
  [-33.8, -74],
  [5.3, -34.7],
]

export interface MonitorMapProps {
  geometry: GeometryResponse | undefined
  states: GeometryResponse | undefined
  values: MapResponse | undefined
  selected: string | null
  hovered: string | null
  /** Space the floating cards take on wide screens, so fits keep the country clear of them. */
  insets: { left: number; right: number }
  label: string
  tooltip: (code: string) => string
  onSelect: (code: string) => void
  onHover: (code: string | null) => void
}

function styleFor(values: MapResponse | undefined, code: string, thin: number): L.PathOptions {
  if (!values || values.unavailable) {
    return { fillColor: CLASS_COLOR.novalue, fillOpacity: 1, color: '#FFFFFF', weight: thin, opacity: 0.8 }
  }
  const v = values.values[code]
  const cls = classFor(v, values.breaks, values.unit)
  if (values.unit === '1') {
    return cls === 'blank'
      ? { fillColor: CLASS_COLOR.blank, fillOpacity: 1, color: CLASS_COLOR.blank, weight: thin, opacity: 1 }
      : { fillColor: CLASS_COLOR[cls], fillOpacity: 1, color: DRAWN_EDGE, weight: thin + 0.2, opacity: 1 }
  }
  return { fillColor: CLASS_COLOR[cls], fillOpacity: 1, color: '#FFFFFF', weight: thin, opacity: 0.8 }
}

function Layers(props: MonitorMapProps) {
  const map = useMap()
  const renderer = useMemo(() => L.canvas({ padding: 0.2, tolerance: 2 }), [])
  useRendererCleanup(map, renderer)
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })
  const units = useRef<L.GeoJSON | null>(null)
  const stateLines = useRef<L.GeoJSON | null>(null)
  const outline = useRef<L.GeoJSON | null>(null)
  const hoverLine = useRef<L.GeoJSON | null>(null)
  const thin = props.geometry?.level === 'municipality' ? 0.3 : 0.8

  // Zoom buttons at the top left, beside the control card (the site's own floating
  // widgets sit at the bottom corners).
  useEffect(() => {
    const zoom = L.control.zoom({ position: 'topleft' }).addTo(map)
    return () => {
      zoom.remove()
    }
  }, [map])

  // Fit Brazil once, clear of the floating cards.
  useEffect(() => {
    map.fitBounds(BRAZIL, {
      paddingTopLeft: [props.insets.left + 8, 8],
      paddingBottomRight: [props.insets.right + 8, 8],
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  // The units of the level: built when the geometry changes, never per value change.
  useEffect(() => {
    const geometry = props.geometry
    if (!geometry) return
    const layer = L.geoJSON(geometry as unknown as GeoJSON.GeoJsonObject, {
      renderer,
      style: feature => styleFor(latest.current.values, (feature as GeometryFeature).properties.code, thin),
      onEachFeature: (feature, path) => {
        const code = (feature as GeometryFeature).properties.code
        path.on('click', () => latest.current.onSelect(code))
        path.on('mouseover', () => latest.current.onHover(code))
        path.on('mouseout', () => latest.current.onHover(null))
        path.bindTooltip(() => latest.current.tooltip(code), { sticky: true, direction: 'top', offset: [0, -8] })
      },
    } as L.GeoJSONOptions)
    layer.addTo(map)
    units.current = layer
    stateLines.current?.bringToFront()
    outline.current?.bringToFront()
    return () => {
      layer.remove()
      units.current = null
    }
  }, [map, renderer, props.geometry, thin])

  // Restyle on every new /map answer.
  useEffect(() => {
    const layer = units.current
    if (!layer) return
    layer.setStyle(feature => styleFor(props.values, (feature as unknown as GeometryFeature).properties.code, thin))
  }, [props.values, thin])

  // State lines on top, for orientation.
  useEffect(() => {
    if (!props.states) return
    const layer = L.geoJSON(props.states as unknown as GeoJSON.GeoJsonObject, {
      renderer,
      interactive: false,
      style: { fill: false, color: INK, weight: 0.9, opacity: 0.55 },
    } as L.GeoJSONOptions).addTo(map)
    stateLines.current = layer
    return () => {
      layer.remove()
      stateLines.current = null
    }
  }, [map, renderer, props.states])

  // Selected and hovered outlines.
  useEffect(() => {
    outline.current?.remove()
    outline.current = null
    const feature = props.selected ? props.geometry?.features.find(f => f.properties.code === props.selected) : undefined
    if (!feature) return
    const layer = L.geoJSON(feature as unknown as GeoJSON.GeoJsonObject, {
      renderer,
      interactive: false,
      style: { fill: false, color: INK, weight: 2.5 },
    } as L.GeoJSONOptions).addTo(map)
    outline.current = layer
    const wide = props.insets.left > 0
    map.fitBounds(layer.getBounds(), {
      maxZoom: Math.max(map.getZoom(), 6),
      paddingTopLeft: [props.insets.left + 24, 24],
      paddingBottomRight: [props.insets.right + 24, 24],
      animate: !wide ? false : undefined,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, renderer, props.selected, props.geometry])

  useEffect(() => {
    hoverLine.current?.remove()
    hoverLine.current = null
    const feature = props.hovered ? props.geometry?.features.find(f => f.properties.code === props.hovered) : undefined
    if (!feature) return
    hoverLine.current = L.geoJSON(feature as unknown as GeoJSON.GeoJsonObject, {
      renderer,
      interactive: false,
      style: { fill: false, color: INK, weight: 1.5, dashArray: '3 3' },
    } as L.GeoJSONOptions).addTo(map)
  }, [map, renderer, props.hovered, props.geometry])

  return null
}

export default function MonitorMap(props: MonitorMapProps) {
  return (
    <MapContainer
      preferCanvas
      zoomControl={false}
      attributionControl={false}
      zoomSnap={0.25}
      minZoom={3}
      maxZoom={11}
      bounds={BRAZIL}
      className='h-full w-full bg-paper-sunken lg:[&_.leaflet-top.leaflet-left]:ml-[320px]'
      aria-label={props.label}
    >
      <Layers {...props} />
    </MapContainer>
  )
}
