'use client'

/**
 * Plate 1 on the Monitor's own page: a react-leaflet MapContainer, drawn as a
 * plate on paper with no basemap, holding the bbp biomass layer. All drawing
 * lives in BbpBiomassLayer, so /map can host the same layer in its own map.
 * Loaded with next/dynamic only.
 */
import { MapContainer } from 'react-leaflet'
import BbpBiomassLayer, { BBP_LAYER_CLASS, BRAZIL, reducedMotion, type BbpBiomassLayerProps } from './BbpBiomassLayer'

export type MonitorMapProps = BbpBiomassLayerProps

export default function MonitorMap(props: MonitorMapProps) {
  const still = reducedMotion()
  return (
    <MapContainer
      preferCanvas
      zoomControl={false}
      attributionControl={false}
      zoomAnimation={!still}
      fadeAnimation={!still}
      markerZoomAnimation={!still}
      zoomSnap={0.25}
      minZoom={3}
      maxZoom={11}
      bounds={BRAZIL}
      className={[
        'h-full w-full bg-paper',
        'lg:[&_.leaflet-top.leaflet-left]:ml-[320px]',
        BBP_LAYER_CLASS,
      ].join(' ')}
      aria-label={props.label}
    >
      <BbpBiomassLayer {...props} />
    </MapContainer>
  )
}
