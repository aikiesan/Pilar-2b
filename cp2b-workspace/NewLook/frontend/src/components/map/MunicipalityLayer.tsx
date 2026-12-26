/**
 * PILAR-2b V3 - Municipality Layer Component
 * Renders municipalities as choropleth polygons with YlGnBu color scale
 */

'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { GeoJSON, useMap } from 'react-leaflet';
import {
  NextIntlClientProvider,
  useLocale,
  useMessages,
  useTimeZone,
  useTranslations,
} from 'next-intl';
import type { GeoJsonObject, Feature } from 'geojson';
import type { MunicipalityCollection, MunicipalityFeature, MunicipalityProperties, DisplayMetric } from '@/types/geospatial';
import type { ColorMode } from '@/types/geospatial';
import type { BiomassType, ResidueType } from '@/types/map';
import MunicipalityPopup from '../dashboard/MunicipalityPopup';
import L from 'leaflet';
import { createRoot } from 'react-dom/client';
import type { MapValue } from '@/lib/mapValues';
import { getMetricSpec, getMetricColor } from '@/lib/mapMetrics';
import { isSaoPaulo, BETA_STYLE } from '@/lib/mapScope';
import { DEFAULT_MAP_OPACITY, noDataOpacity } from '@/lib/mapOpacity';
import { useCvdPalette } from '@/hooks/useCvdPalette';
import { useMapPalette } from '@/hooks/useMapPalette';
import { useFormat } from '@/hooks/useFormat';
import { useMetricText } from '@/hooks/useMetricText';
import { useSelectionLabel } from '@/hooks/useSelectionLabel';
import type { MapScenarioKey } from '@/data/scenarioFactors';
import { escapeHtml } from '@/lib/html';
import { crossFadePaneCanvas } from '@/lib/mapCrossFade';
import { featureSetKey, scopeLayerFeatures } from './municipalityLayerScope';

interface MunicipalityLayerProps {
  data: MunicipalityCollection;
  opacity?: number;
  biomassType?: BiomassType;
  selectedResidues?: ResidueType[];
  displayMetric?: DisplayMetric;
  colorMode?: ColorMode;
  mapScenario?: string;
  daltonic?: boolean;
  /**
   * Class limits (display units) computed by the parent from the visible São
   * Paulo distribution. Null falls back to the metric's fixed ladder. Shared
   * with MapLegend so the swatch ranges describe this exact classification.
   */
  scaleBreaks?: number[] | null;
  /**
   * Whether the non-SP (beta) municipalities are drawn at all. When false the
   * features are removed from the collection rather than styled transparent —
   * a transparent polygon still hit-tests, so an invisible beta municipality
   * would keep stealing hovers and clicks from the SP layer beneath the cursor.
   */
  showNationalBeta?: boolean;
  /** Paint MG with the active ramp when the MG pilot is the selected scope. */
  paintBetaData?: boolean;
  /**
   * Overrides the choropleth fill (the bivariate analyses): the fill for a
   * municipality code, or null for no data. Municipalities it does not cover
   * keep the beta context style.
   */
  fillOverride?: ((code: string) => string | null | undefined) | null;
  /** The click's DOM event comes second, so the map can tell a shape click from an empty-map one. */
  onMunicipalityClick?: (feature: MunicipalityFeature, domEvent?: Event) => void;
  onMunicipalityHover?: (feature: MunicipalityFeature | null, e?: MouseEvent) => void;
}

// Cluster choropleth — 4 distinct qualitative colors

// Choropleth colours (per-metric ramps, display-unit breaks, daltonic palette)
// live in one place — lib/mapMetrics.ts — so the layer, legend and popup agree.

// "No data" is not the bottom of the ramp. A distinct medium grey (well clear of
// both the YlGnBu ramp and the near-white zero swatch) says "we never loaded this
// municipality", so a data gap can never be misread as a low value — the whole
// reason the API stopped coercing null to 0 (migration 025). The legend labels it.
export const NO_DATA_FILL = '#cbd5e1';
const noDataStyle = (opacity: number) => ({
  fillColor: NO_DATA_FILL,
  weight: 0.5,
  opacity: 0.5,
  color: '#94a3b8',
  fillOpacity: noDataOpacity(opacity),
});
/** The edge between municipalities: thin and see-through, so the outlines do not darken the map. */
const EDGE = { weight: 0.65, opacity: 0.45, color: '#4b5563' } as const;

export default function MunicipalityLayer({
  data,
  opacity = DEFAULT_MAP_OPACITY,
  biomassType = 'total',
  selectedResidues = [],
  displayMetric = 'biomass_tons',
  colorMode = 'biogas',
  mapScenario = 'baseline',
  daltonic = false,
  scaleBreaks = null,
  showNationalBeta = true,
  paintBetaData = false,
  fillOverride = null,
  onMunicipalityClick,
  onMunicipalityHover,
}: MunicipalityLayerProps) {
  const t = useTranslations('Map');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const metricText = useMetricText();
  const selectionLabel = useSelectionLabel();
  // The click popup is rendered into its own React root (Leaflet owns that DOM
  // node), which does not inherit this tree's providers — so the catalog is
  // handed to it explicitly.
  const locale = useLocale();
  const messages = useMessages();
  const timeZone = useTimeZone();
  const metricSpec = getMetricSpec(displayMetric);
  // Selected CVD palette (only used when `daltonic` is on). Reading it here means
  // changing the palette in the legend restyles the choropleth reactively.
  const [cvdPalette] = useCvdPalette();
  // The chosen palette ("Escala de cores", used when daltonic is off). Same reactive story: switching
  // it in the Temas tab or applying a preset restyles the polygons in place.
  const [mapPalette] = useMapPalette();

  // Drop the beta features entirely when the layer is off — see the prop doc:
  // hiding by style leaves the polygons hit-testable. The MG scope keeps them
  // (they are the scope). Memoized so toggling any other control does not
  // rebuild the 5,571-feature array.
  const scopedData = useMemo(
    () => scopeLayerFeatures(data, { showNationalBeta, paintBetaData }),
    [data, showNationalBeta, paintBetaData]
  );

  // Opacity changes (the slider — the most frequent map interaction) restyle
  // the existing layer via react-leaflet's setStyle instead of remounting all
  // polygons: `opacity` is deliberately NOT in the <GeoJSON> key below, and a
  // new `style` identity (useCallback dep) triggers the restyle. The hover
  // handlers are bound once per mount, so they read this ref rather than a
  // stale closed-over prop.
  const opacityRef = useRef(opacity);
  opacityRef.current = opacity;
  // Same story for the analysis fill: the hover handlers read the current one.
  const fillOverrideRef = useRef(fillOverride);
  fillOverrideRef.current = fillOverride;
  // And for the click and hover handlers: they change with the open tool, and
  // a handler bound at mount kept the tool that was open then. Opened with
  // Truck reach, the map went on ignoring municipality clicks after it closed.
  const clickRef = useRef(onMunicipalityClick);
  const hoverRef = useRef(onMunicipalityHover);
  useEffect(() => {
    clickRef.current = onMunicipalityClick;
    hoverRef.current = onMunicipalityHover;
  });

  /** The analysis fill for a feature: a colour, null for no data, undefined when not covered. */
  const overrideFill = (props: MunicipalityProperties): string | null | undefined =>
    fillOverrideRef.current ? fillOverrideRef.current(String(props.ibge_code)) : undefined;

  // Display value + coverage. Biomass reads served per-sector tonnage; biogas reads
  // the canonical municipality total at the chosen scenario. Both preserve null so
  // the style can render no_data distinctly instead of as a zero.
  const getMapValue = (props: MunicipalityProperties): MapValue =>
    metricSpec.rawValue(props, {
      biomassType,
      selectedResidues,
      scenario: mapScenario as MapScenarioKey,
    });

  // Style function for polygons (choropleth). Memoized so its identity only
  // changes when the visual inputs change — react-leaflet calls setStyle on
  // the mounted layer whenever the `style` prop identity changes.
  const style = useCallback((feature?: Feature) => {
    if (!feature || !feature.properties) return {};

    if (fillOverride) {
      const fill = overrideFill(feature.properties as MunicipalityProperties);
      if (fill === undefined) return { ...BETA_STYLE };
      if (fill === null) return noDataStyle(opacity);
      return { ...EDGE, fillColor: fill, fillOpacity: opacity };
    }

    // Scope check precedes every colour mode — including cluster and C/N. The
    // canonical pipeline, the FDE audit and the K-means clustering were all run
    // on São Paulo, so a non-SP municipality has nothing validated to encode in
    // ANY of the ramps. It is drawn as flat context and nothing else.
    if (!isSaoPaulo((feature.properties as MunicipalityProperties).ibge_code) && !paintBetaData) {
      return { ...BETA_STYLE };
    }

    const { value, coverage } = getMapValue(feature.properties as MunicipalityProperties);
    // no_data is rendered as a distinct grey, never as a ramp value. This is where
    // the backend's null/coverage distinction becomes visible on the map.
    if (value === null || coverage === 'no_data') {
      return noDataStyle(opacity);
    }

    // SP and MG share the same quantitative ramp, so equal concentrations mean
    // equal colours, and the same subtle grey outline. MG had a strong blue
    // outline to mark the pilot; its beta notice, legend and scope tag do that.
    return {
      fillColor: getMetricColor(value, metricSpec, daltonic, cvdPalette, scaleBreaks, mapPalette),
      ...EDGE,
      fillOpacity: opacity,
    };
    // getMapValue is recreated per render but only depends on the deps listed here,
    // so listing them directly keeps the identity stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorMode, displayMetric, biomassType, selectedResidues, mapScenario, daltonic, cvdPalette, mapPalette, opacity, scaleBreaks, paintBetaData, fillOverride]);

  // A new colouring (metric, scenario, colour mode, palette, analysis) fades
  // over the old one: the canvas is copied before Leaflet repaints it on the
  // next frame. Opacity is left out: the slider restyles on every step.
  const map = useMap();
  const look = [colorMode, displayMetric, biomassType, selectedResidues.join(','), mapScenario, daltonic,
    cvdPalette, mapPalette, scaleBreaks, paintBetaData, showNationalBeta, fillOverride];
  const lastLook = useRef<unknown[] | null>(null);
  useLayoutEffect(() => {
    const before = lastLook.current;
    lastLook.current = look;
    if (before && before.some((value, i) => value !== look[i])) crossFadePaneCanvas(map, map.getPane('overlayPane'));
    // `look` is a new array each render; its items are the dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ...look]);

  // Tooltip value in the active metric's display unit. null -> "No data", so the
  // tooltip never shows a fabricated 0 for a municipality we have no data for.
  const metricUnit = metricText(displayMetric).unit;
  const formatTooltipValue = (value: number | null): string =>
    value === null
      ? tCommon('states.no_data')
      : `${format.compact(metricSpec.toDisplay(value))} ${metricUnit}`;

  // Event handlers for each feature
  const onEachFeature = (feature: any, layer: L.Layer) => {
    if (!feature || !feature.properties) return;

    const props = feature.properties;
    const biogasValue = getMapValue(props).value;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const isCanonicalPaint = isSaoPaulo(props.ibge_code) || paintBetaData;

    // Tooltip (hover) — only bind HTML tooltip when no hover handler (mobile fallback)
    if (!onMunicipalityHover) {
      // A beta municipality still gets its value — hiding it would be its own
      // kind of dishonesty — but the value never appears without the caveat
      // attached to it, in the same tooltip, at the same moment it is read.
      const valueLine = `<span style="font-size:11px;color:rgba(255,255,255,0.9);">${escapeHtml(selectionLabel(biomassType, selectedResidues))}: ${escapeHtml(formatTooltipValue(biogasValue))}</span>`;
      const tooltipBody = isCanonicalPaint
        ? valueLine
        : `${valueLine}<br/><span style="font-size:10px;color:#fbbf24;font-weight:600;">⚠ ${t('beta.badge')}</span>`;

      layer.bindTooltip(
        `<div style="text-align:center;padding:4px;">
          <strong style="font-size:12px;color:white;">${escapeHtml(props.name)}</strong><br/>
          ${tooltipBody}
        </div>`,
        { permanent: false, direction: 'top', className: 'custom-tooltip', offset: [0, -10] }
      );
    }

    // Popup (click) — only bind popup when no click handler (mobile fallback)
    if (!onMunicipalityClick) {
      const popupWidth = isMobile
        ? Math.min(window.innerWidth - 32, 340)
        : 560;

      layer.bindPopup(() => {
        const container = L.DomUtil.create('div');
        const root = createRoot(container);

        root.render(
          <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
            <MunicipalityPopup
              properties={props}
              metric={displayMetric}
              scenario={mapScenario as MapScenarioKey}
            />
          </NextIntlClientProvider>
        );
        // Leaflet re-invokes this factory (new container + root) on every
        // open — unmount when the popup closes, or each open leaks a root.
        layer.once('popupclose', () => {
          setTimeout(() => root.unmount(), 0);
        });
        return container;
      }, {
        maxWidth: popupWidth,
        minWidth: isMobile ? Math.min(window.innerWidth - 32, 300) : 560,
        maxHeight: isMobile ? 420 : 550,
        className: 'municipality-popup',
        autoPan: true,
        autoPanPadding: [10, 10],
        keepInView: true,
      });
    }

    // Hover effects for polygons
    if (layer instanceof L.Path) {
      layer.on({
        mouseover: (e) => {
          const target = e.target;
          // Beta polygons acknowledge the cursor but stay in the background
          // tier: a muted outline, no fill boost, and no bringToFront — lifting
          // them above SP would invert the hierarchy the whole change exists to
          // establish.
          // During an analysis, municipalities outside the analysed state are
          // painted as background too, so they hover like beta polygons.
          const foreground =
            isCanonicalPaint &&
            !(fillOverrideRef.current && overrideFill(feature.properties as MunicipalityProperties) === undefined);
          target.setStyle(
            foreground
              ? { weight: 2, opacity: 0.8, color: '#000000', fillOpacity: opacityRef.current && Math.min(opacityRef.current + 0.2, 1) }
              : { weight: 1.2, color: '#475569', fillOpacity: 0.3 }
          );
          if (foreground) target.bringToFront();

          // Desktop: call hover handler with feature + mouse event
          if (hoverRef.current) {
            hoverRef.current(feature as MunicipalityFeature, e.originalEvent as MouseEvent);
          }
        },
        mouseout: (e) => {
          const target = e.target;
          const fill = overrideFill(feature.properties as MunicipalityProperties);
          if (fillOverrideRef.current) {
            // Same three cases as the style function: outside the analysed
            // state (undefined) is background, null is no data, else the cell.
            target.setStyle(
              fill === undefined
                ? BETA_STYLE
                : fill === null
                  ? noDataStyle(opacityRef.current)
                  : { ...EDGE, fillOpacity: opacityRef.current, fillColor: fill }
            );
            hoverRef.current?.(null);
            return;
          }
          if (!isCanonicalPaint) {
            target.setStyle(BETA_STYLE);
            hoverRef.current?.(null);
            return;
          }
          const { value, coverage } = getMapValue(feature.properties as MunicipalityProperties);
          if (value === null || coverage === 'no_data') {
            target.setStyle(noDataStyle(opacityRef.current));
            hoverRef.current?.(null);
            return;
          }
          const resetColor = getMetricColor(getMapValue(feature.properties as MunicipalityProperties).value ?? 0, metricSpec, daltonic, cvdPalette, scaleBreaks, mapPalette);
          target.setStyle({
            ...EDGE,
            fillOpacity: opacityRef.current,
            fillColor: resetColor,
          });

          // Desktop: clear hover
          if (hoverRef.current) {
            hoverRef.current(null);
          }
        },
        click: (event?: L.LeafletMouseEvent) => {
          // Desktop: open profile panel instead of popup
          if (clickRef.current) {
            if (event) clickRef.current(feature as MunicipalityFeature, event.originalEvent);
            else clickRef.current(feature as MunicipalityFeature);
          }
        },
      });
    }
  };

  return (
    <GeoJSON
      // The key remounts the layer when anything bound at creation time
      // changes: tooltip/popup content (locale, biomassType, displayMetric,
      // colorMode, selectedResidues) or the data itself (mapScenario — react-leaflet only
      // reads `data` on mount). Opacity is intentionally absent: it flows
      // through the memoized `style` -> setStyle without a remount. The
      // feature set is in the key too: a scope switch with the beta layer on
      // changes the features but none of the flags.
      key={`${locale}-${biomassType}-${displayMetric}-${colorMode}-${mapScenario}-${showNationalBeta}-${paintBetaData}-${selectedResidues.join(',')}-${featureSetKey(scopedData)}`}
      data={scopedData as GeoJsonObject}
      style={style}
      onEachFeature={onEachFeature}
    />
  );
}
