/**
 * PILAR-2b V3 - Infrastructure Layer Component (Optimized)
 * Renders infrastructure GeoJSON layers with React Query caching
 */

'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { GeoJSON, Marker, Popup, useMap } from 'react-leaflet';
import type { GeoJsonObject, Feature } from 'geojson';
import L from 'leaflet';
import { logger } from '@/lib/logger';
import { useFormat } from '@/hooks/useFormat';
import { useInfrastructureLayer } from '@/hooks/useGeospatialData';
import { layerLineStyle, symbolSvg } from '@/data/layerSymbols';
import { escapeHtml } from '@/lib/html';
import { placeFeatures, type PlaceOutline } from '@/lib/placeFeatures';
import { useDataSources } from '@/hooks/useDataSources';
import { layerSources, type DataSource } from '@/lib/dataSources';
import { useRendererCleanup } from './useRendererCleanup';
import { fadePaneIn, fadePaneOut } from '@/lib/mapCrossFade';

/** What a layer's load came to. The map words it (Map.layerAlert); server notes go to the log. */
export type InfrastructureLayerStatus = {
  layerType: string;
  state: 'loading' | 'empty' | 'error' | 'ready';
  featureCount?: number;
};

// Hyphenated ids are the legacy São Paulo shapefile layers; snake_case ids are
// the national PostGIS layers (migration 023 / MapBiomas 10.1 INFRAESTRUTURA).
// The id shape is what useInfrastructureLayer routes on, so keep them distinct.
type LegacySpLayer =
  | 'railways' | 'pipelines' | 'substations' | 'biogas-plants'
  | 'transmission-lines' | 'etes'
  | 'admin-regions' | 'intermediate-regions' | 'immediate-regions';

export type NationalLayer =
  | 'biogas_plant' | 'biodiesel_plant' | 'ethanol_plant' | 'slaughterhouse'
  | 'biomass_thermal_plant' | 'substation' | 'transmission_line'
  | 'gas_pipeline_transport' | 'gas_pipeline_distribution'
  // Rota de escoamento: onde o biometano entra na malha
  | 'gas_delivery_point' | 'compression_station' | 'gas_processing_unit'
  | 'gas_pipeline_outflow'
  // Restrição de sítio: mobilizável não é o mesmo que licenciável
  | 'protected_area_state' | 'indigenous_territory' | 'settlement'
  // Logística
  | 'highway_state' | 'highway_federal';

interface InfrastructureLayerProps {
  layerType: LegacySpLayer | NationalLayer;
  onStatus?: (status: InfrastructureLayerStatus) => void;
  /** Server-side UF filter; national layers only. */
  uf?: string;
  /** Server-side bbox filter, for layers whose uf is NULL by design (lines and
   *  polygons that cross state borders). 'min_lng,min_lat,max_lng,max_lat'. */
  bbox?: string;
  /** Draw only what this place holds of the layer; the caller gives each place its own `key`. */
  within?: PlaceOutline;
  /**
   * Leaflet pane to draw into. Infrastructure must sit ABOVE the municipality
   * choropleth: that choropleth renders on a canvas in the default overlayPane
   * (z 400), and infra lines/polygons are SVG in the same pane — so without a
   * dedicated higher pane the pipelines/highways/protected areas would be buried
   * under the fill. MapComponent creates an 'infrastructure' pane at z 450.
   */
  pane?: string;
}

// Layer styling configurations
const layerStyles: Record<string, any> = {
  railways: {
    ...layerLineStyle('railways'),
    weight: 2,
    opacity: 0.7
  },
  pipelines: {
    color: '#FF6B35',
    weight: 3,
    opacity: 0.8
  },
  'transmission-lines': {
    color: '#FFD700',
    weight: 2,
    opacity: 0.7,
    dashArray: '5, 5'
  },
  'admin-regions': {
    color: '#4169E1',
    weight: 2,
    opacity: 0.6,
    fillColor: '#4169E1',
    fillOpacity: 0.1
  },
  'intermediate-regions': {
    color: '#9370DB',
    weight: 2,
    opacity: 0.6,
    fillColor: '#9370DB',
    fillOpacity: 0.1
  },
  'immediate-regions': {
    color: '#8A2BE2',
    weight: 1.5,
    opacity: 0.6,
    fillColor: '#8A2BE2',
    fillOpacity: 0.1
  },
  substations: {
    // Point features use markers instead of styles
  },
  'biogas-plants': {
    // Point features use markers instead of styles
  },
  etes: {
    // Point features use markers instead of styles
  },

  // ── National layers (migration 023) ──────────────────────────────────────
  // Line layers need a style; the point layers below fall through to markers.
  transmission_line: {
    ...layerLineStyle('transmission_line'),
    weight: 2,
    opacity: 0.7
  },
  gas_pipeline_transport: {
    ...layerLineStyle('gas_pipeline_transport'),
    weight: 3,
    opacity: 0.8
  },
  gas_pipeline_distribution: {
    ...layerLineStyle('gas_pipeline_distribution'),
    weight: 2,
    opacity: 0.8
  },
  // Escoamento: mesma família cromática dos outros gasodutos, tom distinto.
  gas_pipeline_outflow: {
    ...layerLineStyle('gas_pipeline_outflow'),
    weight: 1.8,
    opacity: 0.75
  },
  // Restrição de sítio — contorno visível, preenchimento discreto. São camadas
  // de contexto: precisam ser lidas como limite, não competir com o coroplético.
  protected_area_state: {
    color: '#166534',
    weight: 1,
    opacity: 0.7,
    fillColor: '#22C55E',
    fillOpacity: 0.18
  },
  indigenous_territory: {
    color: '#92400E',
    weight: 1,
    opacity: 0.7,
    fillColor: '#F59E0B',
    fillOpacity: 0.18
  },
  settlement: {
    color: '#B4532A',
    weight: 0.8,
    opacity: 0.6,
    fillColor: '#FB923C',
    fillOpacity: 0.15
  },
  // Rodovias: finas e neutras. São referência de leitura para o resto do mapa,
  // nunca o dado em inspeção.
  highway_state: {
    ...layerLineStyle('highway_state'),
    weight: 0.8,
    opacity: 0.55
  },
  highway_federal: {
    ...layerLineStyle('highway_federal'),
    weight: 1.2,
    opacity: 0.65
  },
  biogas_plant: {},
  biodiesel_plant: {},
  ethanol_plant: {},
  slaughterhouse: {},
  biomass_thermal_plant: {},
  substation: {}
};

/** A point layer's marker: the symbol its row has in the list (data/layerSymbols). One icon per layer, shared by its points. */
const icons = new Map<string, L.DivIcon>();
function symbolIcon(id: string): L.DivIcon {
  let icon = icons.get(id);
  if (!icon) {
    icon = L.divIcon({ className: 'map-symbol', html: symbolSvg(id), iconSize: [18, 18], iconAnchor: [9, 9] });
    icons.set(id, icon);
  }
  return icon;
}

/** The old São Paulo plants file holds four types in one layer, told apart by their subtype. */
function legacyPlantSymbol(props: { SUBTIPO?: string; TIPO_PLANT?: string }): string {
  const type = `${props.SUBTIPO ?? ''} ${props.TIPO_PLANT ?? ''}`.toLowerCase();
  if (type.includes('etanol')) return 'ethanol_plant';
  if (type.includes('biometano')) return 'biomethane';
  if (/\bute\b|termel[ée]trica/.test(type)) return 'biomass_thermal_plant';
  return 'biogas_plant';
}

/**
 * Popup markup is built as an HTML string because Leaflet's `bindPopup` takes
 * one. Every interpolated value therefore has to be escaped: the values come
 * from shapefile and PostGIS attributes, which are not user-editable today, but
 * an unescaped template here is a stored-XSS vector the moment any of those
 * fields becomes writable (backlog FE #8). See lib/html.
 */
/** One `<strong>Label:</strong> value` line, or nothing when there is no value. */
function popupRow(label: string, value: unknown, fallback: string): string {
  const text =
    value === null || value === undefined || value === '' ? fallback : String(value);
  return `<p style="margin: 4px 0; font-size: 12px;"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(text)}</p>`;
}

function popupTitle(name: string): string {
  return `<h3 style="margin: 0 0 8px 0; font-size: 14px; font-weight: bold;">${escapeHtml(name)}</h3>`;
}

/** "Fonte: MapBiomas 10.1 (a conferir)": the layer's sources, linked where the registry has a link. */
function popupSources(sources: DataSource[], label: string, unchecked: string): string {
  if (!sources.length) return '';
  const items = sources
    .map((s) =>
      s.url
        ? `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.short)}</a>`
        : `${escapeHtml(s.short)}${s.to_check ? ` (${escapeHtml(unchecked)})` : ''}`,
    )
    .join(', ');
  return `<p style="margin: 6px 0 0; font-size: 11px; color: #6b7280;">${escapeHtml(label)} ${items}</p>`;
}

export default function InfrastructureLayer({ layerType, onStatus, uf, bbox, within, pane }: InfrastructureLayerProps) {
  const t = useTranslations('Map.infrastructure');
  const tSources = useTranslations('dataSources');
  // Lines and areas draw as SVG in their pane, never on a canvas. With the
  // map's preferCanvas, a canvas renderer here would be a full-size layer
  // above the municipalities that catches every click and hit-tests only its
  // own lines, and Leaflet keeps it after the layer goes, so the municipalities
  // could no longer be clicked. SVG catches the pointer on its painted lines
  // only (their popups still open), and lets every other click through.
  // GeoJSON's props leave `renderer` out of their type, though Leaflet hands
  // it to every path the layer makes; it is passed as a spread for that. It
  // has to be an option, not a style: the renderer is chosen when a path is
  // added, and a style only reaches setStyle().
  const map = useMap();
  // Each layer draws into a pane of its own inside `pane`, so it fades in and
  // out as one picture (lib/mapCrossFade) without touching the others. Like
  // its parent, it never catches the pointer itself.
  const layerPane = useMemo(() => {
    const parent = pane ? map.getPane(pane) : undefined;
    if (!pane || !parent) return pane;
    const name = `${pane}-${layerType}`;
    if (!map.getPane(name)) map.createPane(name, parent).style.pointerEvents = 'none';
    return name;
  }, [map, pane, layerType]);
  const rendererOption = useMemo(
    () => (layerPane ? ({ renderer: L.svg({ pane: layerPane }) } as Pick<L.PathOptions, 'renderer'>) : {}),
    [layerPane],
  );
  useRendererCleanup(map, rendererOption.renderer);
  const format = useFormat();
  // Read when a popup opens, so popups bound before the registry arrived still cite it.
  const sources = useRef<DataSource[]>([]);
  const catalog = useDataSources();
  useEffect(() => {
    sources.current = layerSources(catalog, layerType);
  }, [catalog, layerType]);
  // Use React Query hook for automatic caching and background refetching
  const { data: served, loading, error, isFetching } = useInfrastructureLayer(layerType, true, uf, bbox);
  const data = useMemo(
    () => (served && within && Array.isArray(served.features) ? placeFeatures(served, within.ufs, within.outlines) : served),
    [served, within],
  );
  const featureCount = Array.isArray(data?.features) ? data.features.length : 0;

  useEffect(() => {
    if (!onStatus) return;

    if (loading || (isFetching && !data)) {
      onStatus({ layerType, state: 'loading' });
      return;
    }

    if (error) {
      onStatus({ layerType, state: 'error' });
      return;
    }

    if (data && featureCount === 0) {
      // The server's explanation ("No features loaded for layer …") is English-only.
      const note = data.metadata?.error || data.metadata?.note;
      if (note) logger.info(`${layerType} layer is empty:`, note);
      onStatus({ layerType, state: 'empty', featureCount });
      return;
    }

    if (data) {
      onStatus({ layerType, state: 'ready', featureCount });
    }
  }, [data, error, featureCount, isFetching, layerType, loading, onStatus, t]);

  // Fades in when it first draws; turned off, a copy of it fades out. The
  // clean-up is a layout effect's so it runs before react-leaflet removes
  // the layer's paths and markers.
  const drawn = !loading && !error && !!data && featureCount > 0;
  useLayoutEffect(() => {
    if (!drawn || !layerPane || layerPane === pane) return;
    const own = map.getPane(layerPane);
    fadePaneIn(own);
    return () => fadePaneOut(map, own);
  }, [map, drawn, layerPane, pane]);

  // Show subtle loading indicator when refetching in background
  if (isFetching && !data) {
    logger.info(`Loading ${layerType} layer...`);
  }

  // Don't render geometry while loading or if there's an error. The parent map
  // receives the status above and can surface it to users instead of failing silently.
  if (loading || error || !data || featureCount === 0) {
    if (error) {
      logger.error(`Error loading ${layerType} layer:`, error);
    }
    return null;
  }

  logger.info(`Rendering ${layerType} layer (cached: ${!isFetching})`);

  // Style function for line features (roads, pipelines)
  const style = (feature?: Feature) => {
    return layerStyles[layerType] || {
      color: '#666',
      weight: 2,
      opacity: 0.7
    };
  };

  // Point to layer function for point features (substations, biogas plants, ETEs)
  const pointToLayer = (feature: any, latlng: L.LatLng) => {
    const symbol =
      layerType === 'biogas-plants'
        ? legacyPlantSymbol(feature.properties)
        : layerType === 'substations'
          ? 'substation'
          : layerType;
    const icon = symbolIcon(symbol);

    // Same pane as the paths so every infrastructure feature sits above the
    // municipality choropleth (markers default to markerPane, which is already
    // above it, but keeping them together makes the layering explicit).
    return L.marker(latlng, layerPane ? { icon, pane: layerPane } : { icon });
  };

  // Event handlers for each feature
  const onEachFeature = (feature: any, layer: L.Layer) => {
    const props = feature.properties;

    let popupContent = `<div style="font-family: sans-serif; max-width: 280px;">`;

    const na = t('na');
    // Each branch declares its rows; the shared helpers handle escaping and the
    // "no value" fallback, so the seven near-identical templates that used to
    // live here are now one code path.
    let name: string;
    let rows: Array<[string, unknown]>;

    if (layerType === 'railways') {
      name = props.nome || props.name || props.NOME || t('names.road');
      rows = [
        [t('fields.type'), props.tipo || props.type || t('names.road')],
        [t('fields.operator'), props.operador || props.operator],
        [t('fields.status'), props.status || props.STATUS],
      ];
    } else if (layerType === 'pipelines') {
      // Actual fields: Nome_Dut_1, Label, name, Transporta, Diam_Pol_x, P_Max_Op, situaDuo, COMPRIM_KM
      name = props.Nome_Dut_1 || props.Label || props.name || t('names.pipeline');
      rows = [
        [t('fields.type'), props.name || t('names.pipeline')],
        [t('fields.operator'), props.Transporta || props.operator],
        [t('fields.diameter'), props.Diam_Pol_x ? t('units.inches', { value: format.number(props.Diam_Pol_x) }) : null],
        [t('fields.max_pressure'), props.P_Max_Op ? `${format.number(props.P_Max_Op)} bar` : null],
        [t('fields.length'), props.COMPRIM_KM ? `${format.number(props.COMPRIM_KM, { decimals: 1, minDecimals: 1 })} km` : null],
        [t('fields.status'), props.situaDuo],
      ];
      if (props.MUNIC_ORIG && props.MUNIC_DEST) {
        rows.push([t('fields.section'), `${props.MUNIC_ORIG} → ${props.MUNIC_DEST}`]);
      }
    } else if (layerType === 'transmission-lines') {
      // Actual fields: Nome, label, Concession, Tensao, Extensao, Ano_Opera
      name = props.Nome || props.label || props.name || t('names.transmission_line');
      rows = [
        [t('fields.concessionaire'), props.Concession || props.concession],
        [t('fields.voltage'), props.Tensao || props.tensao],
        [t('fields.length'), props.Extensao],
        [t('fields.operation_year'), props.Ano_Opera],
      ];
    } else if (layerType === 'substations') {
      // Actual fields: nome, potencia, combust, propriet, ceg, ini_oper
      name = props.nome || props.name || t('names.substation');
      rows = [
        [t('fields.power'), props.potencia ? `${format.number(props.potencia)} kW` : null],
        [t('fields.fuel'), props.combust],
        [t('fields.owner'), props.propriet],
        [t('fields.ceg'), props.ceg],
        [t('fields.operation_start'), props.ini_oper],
      ];
    } else if (layerType === 'biogas-plants') {
      // Actual fields: TIPO_PLANT, SUBTIPO, STATUS, FONTE_DADO
      name = props.TIPO_PLANT
        ? t('names.biogas_plant_of', { type: props.TIPO_PLANT })
        : t('names.biogas_plant');
      rows = [
        [t('fields.type'), props.TIPO_PLANT || t('names.biogas')],
        [t('fields.subtype'), props.SUBTIPO],
        [t('fields.status'), props.STATUS],
        [t('fields.source'), props.FONTE_DADO],
      ];
    } else if (layerType === 'etes') {
      // Actual fields: ETE_NM, ETE_DS_STA, ETE_DS_TIP, ETE_QT_POP, ETE_PC_REM, ETE_DS_TI
      name = props.ETE_NM || props.name || t('names.ete');
      rows = [
        [t('fields.status'), props.ETE_DS_STA],
        [t('fields.treatment_type'), props.ETE_DS_TIP],
        [t('fields.system'), props.ETE_DS_TI],
        [t('fields.population_served'), props.ETE_QT_POP ? format.number(props.ETE_QT_POP) : null],
        [t('fields.removal_efficiency'), props.ETE_PC_REM ? format.percent(props.ETE_PC_REM) : null],
      ];
    } else {
      // Default popup for other layers (admin regions, etc.)
      name = props.name || props.nome || props.NM_MUN || t('no_name');
      rows = [];
    }

    popupContent += popupTitle(name);
    popupContent += rows.map(([label, value]) => popupRow(label, value, na)).join('');

    layer.bindPopup(
      () =>
        popupContent +
        popupSources(sources.current, tSources('label', { count: sources.current.length }), tSources('unchecked')) +
        `</div>`,
      {
        maxWidth: 300,
        className: 'infrastructure-popup'
      },
    );

    // Hover effect for line features
    if (layer instanceof L.Path && (layerType === 'railways' || layerType === 'pipelines' || layerType === 'transmission-lines')) {
      layer.on({
        mouseover: (e) => {
          const target = e.target;
          target.setStyle({
            weight: 5,
            opacity: 1
          });
          target.bringToFront();
        },
        mouseout: (e) => {
          const target = e.target;
          target.setStyle(layerStyles[layerType]);
        }
      });
    }
  };

  return (
    <GeoJSON
      data={data}
      style={style}
      pointToLayer={pointToLayer}
      onEachFeature={onEachFeature}
      pane={layerPane}
      {...rendererOption}
    />
  );
}
