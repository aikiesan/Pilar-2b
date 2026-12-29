'use client';

/**
 * TypologyChoroLayer — BETA
 *
 * Paints municipality polygons by co-digestion typology or nutrient regime.
 * Same shape as CnChoroLayer: a non-interactive overlay in its own pane, so
 * clicks and hover fall through to the MunicipalityLayer underneath and the
 * popup/tooltip behaviour is unchanged.
 *
 * Colours live in @/lib/typologyScale, shared with the legend.
 */

import React, { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { crossFadePaneCanvas, fadePaneIn } from '@/lib/mapCrossFade';
import type { MunicipalityCollection } from '@/types/geospatial';
import type { MunicipalityTypology } from '@/hooks/useTypologyProfiles';
import { noDataOpacity } from '@/lib/mapOpacity';
import { tipologiaColor, regimeColor, TYPOLOGY_NO_DATA_COLOR } from '@/lib/typologyScale';

export type TypologyMap = Record<string, MunicipalityTypology>;

interface TypologyChoroLayerProps {
  geoJsonData: MunicipalityCollection;
  typologyMap: TypologyMap;
  mode: 'tipologia' | 'regime';
  /** When set, only this class keeps its colour; the rest go flat grey. */
  highlightClass?: string | null;
  /** How strongly the colours cover the basemap (0-1). */
  opacity: number;
}

export default function TypologyChoroLayer({
  geoJsonData,
  typologyMap,
  mode,
  highlightClass = null,
  opacity,
}: TypologyChoroLayerProps) {
  const map = useMap();
  const layerRef = useRef<L.GeoJSON | null>(null);
  // Fades in over the map once; after that each repaint cross-fades.
  const shown = useRef(false);
  // The slider restyles the drawn layer (below); a rebuild starts from the current value.
  const opacityRef = useRef(opacity);
  const styleRef = useRef<L.StyleFunction | null>(null);

  useEffect(() => {
    if (!geoJsonData?.features?.length || !Object.keys(typologyMap).length) return;

    if (!map.getPane('typologyChoro')) {
      map.createPane('typologyChoro');
      const pane = map.getPane('typologyChoro')!;
      pane.style.zIndex = '450';
      pane.style.pointerEvents = 'none';
    }

    const style: L.StyleFunction = (feature) => {
      const ibge = feature?.properties?.ibge_code ?? feature?.properties?.cd_mun ?? '';
      const row = typologyMap[String(ibge)];
      // regime_harm — the N-additive classification. Null outside SP, which
      // falls through to the no-data fill below.
      const value = row ? (mode === 'tipologia' ? row.tipologia : row.regime_harm) : null;
      const dimmed = highlightClass != null && value !== highlightClass;
      const fill = !row
        ? TYPOLOGY_NO_DATA_COLOR
        : mode === 'tipologia'
          ? tipologiaColor(value)
          : regimeColor(value);
      return {
        fillColor: dimmed ? '#d4d4d8' : fill,
        fillOpacity: dimmed ? noDataOpacity(opacityRef.current) : opacityRef.current,
        weight: 0,
        stroke: false,
        interactive: false,
      };
    };
    styleRef.current = style;
    const layer = L.geoJSON(geoJsonData as any, { pane: 'typologyChoro', style });

    layer.addTo(map);
    layerRef.current = layer;
    if (!shown.current) {
      shown.current = true;
      fadePaneIn(map.getPane('typologyChoro'));
    }

    return () => {
      // New colours, or the overlay leaving: the old picture fades out.
      crossFadePaneCanvas(map, map.getPane('typologyChoro'));
      layer.remove();
      layerRef.current = null;
    };
  }, [map, geoJsonData, typologyMap, mode, highlightClass]);

  useEffect(() => {
    opacityRef.current = opacity;
    if (styleRef.current) layerRef.current?.setStyle(styleRef.current);
  }, [opacity]);

  return null;
}
