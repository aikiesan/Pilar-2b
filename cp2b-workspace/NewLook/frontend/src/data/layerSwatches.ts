/**
 * The key beside each layer's name: the mark and colour the layer has on the
 * map (InfrastructureLayer's styles, lib/plantLayers), so the list reads as a
 * legend. A layer with no single colour (the municipalities, painted by class)
 * has none.
 */
import { PLANT_LAYERS } from '@/lib/plantLayers';

export interface LayerSwatch {
  kind: 'point' | 'line' | 'area';
  color: string;
}

const LAYER_SWATCHES: Record<string, LayerSwatch> = {
  'intermediate-regions': { kind: 'area', color: '#9370DB' },
  biogas_plant: { kind: 'point', color: PLANT_LAYERS.biogas_plant.color },
  ethanol_plant: { kind: 'point', color: PLANT_LAYERS.ethanol_plant.color },
  biomass_thermal_plant: { kind: 'point', color: PLANT_LAYERS.biomass_thermal_plant.color },
  biodiesel_plant: { kind: 'point', color: PLANT_LAYERS.biodiesel_plant.color },
  slaughterhouse: { kind: 'point', color: '#B22222' },
  substation: { kind: 'point', color: '#FFD700' },
  etes: { kind: 'point', color: '#4682B4' },
  gas_delivery_point: { kind: 'point', color: '#0EA5E9' },
  compression_station: { kind: 'point', color: '#8B5CF6' },
  gas_processing_unit: { kind: 'point', color: '#14B8A6' },
  transmission_line: { kind: 'line', color: '#FFD700' },
  gas_pipeline_transport: { kind: 'line', color: '#FF6B35' },
  gas_pipeline_distribution: { kind: 'line', color: '#FFA07A' },
  gas_pipeline_outflow: { kind: 'line', color: '#FF8C42' },
  railways: { kind: 'line', color: '#8B4513' },
  highway_state: { kind: 'line', color: '#64748B' },
  highway_federal: { kind: 'line', color: '#334155' },
  protected_area_state: { kind: 'area', color: '#166534' },
  indigenous_territory: { kind: 'area', color: '#92400E' },
  settlement: { kind: 'area', color: '#7C2D12' },
};

export const layerSwatch = (id: string): LayerSwatch | undefined => LAYER_SWATCHES[id];
