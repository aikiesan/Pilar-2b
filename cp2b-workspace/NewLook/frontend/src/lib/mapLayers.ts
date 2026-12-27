/**
 * The national layers (PostGIS) and how each is filtered on the server.
 *
 * `scoped`: points that carry their state, so São Paulo and Minas Gerais ask
 * for their own and Brasil for all; the count in the list is what is drawn.
 * `bbox`: lines and polygons whose state the loader leaves empty because they
 * cross borders. Neither is cosmetic: without a filter the paved state
 * highways are 23,332 features instead of the 6,164 São Paulo needs.
 *
 * All are off by default and fetched only when turned on.
 */
import type { NationalLayer } from '@/components/map/InfrastructureLayer';
import type { Messages } from '@/types/i18n';

const SP_BBOX_PARAM = '-53.2,-25.4,-44.1,-19.7';

export const NATIONAL_INFRA_LAYERS: { id: NationalLayer; scoped?: true; uf?: string; bbox?: string }[] = [
  { id: 'biogas_plant', scoped: true },
  { id: 'ethanol_plant', scoped: true },
  { id: 'biomass_thermal_plant', scoped: true },
  { id: 'biodiesel_plant', scoped: true },
  { id: 'slaughterhouse', scoped: true },
  { id: 'substation' },
  { id: 'transmission_line' },
  { id: 'gas_pipeline_transport' },
  { id: 'gas_pipeline_distribution' },
  { id: 'gas_delivery_point', scoped: true },
  { id: 'compression_station', scoped: true },
  { id: 'gas_processing_unit', scoped: true },
  { id: 'settlement', uf: 'SP' },
  { id: 'gas_pipeline_outflow', bbox: SP_BBOX_PARAM },
  { id: 'protected_area_state', bbox: SP_BBOX_PARAM },
  { id: 'indigenous_territory', bbox: SP_BBOX_PARAM },
  { id: 'highway_state', bbox: SP_BBOX_PARAM },
  { id: 'highway_federal', bbox: SP_BBOX_PARAM },
];

const KEYED: ReadonlySet<string> = new Set([...NATIONAL_INFRA_LAYERS.map((l) => l.id), 'etes', 'railways']);
/** Drawn over the municipalities with a symbol of its own, so the legend explains it. */
export const hasSymbolKey = (id: string): id is keyof Messages['Map']['layerNames'] => KEYED.has(id);

export const SCOPED_LAYER_IDS: ReadonlySet<string> = new Set(NATIONAL_INFRA_LAYERS.filter((l) => l.scoped).map((l) => l.id));

/** Brasil draws only what can be asked for the whole country; the rest stays listed, off, with the reason. */
export const BRAZIL_LAYER_IDS: ReadonlySet<string> = new Set(NATIONAL_INFRA_LAYERS.filter((l) => !l.uf && !l.bbox).map((l) => l.id));
