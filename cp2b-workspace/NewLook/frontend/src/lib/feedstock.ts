/**
 * The feedstocks the Biomass Monitor bar paints besides the PAM crops: IBGE PPM
 * herd totals and aquaculture, and SNIS urban waste, per municipality, served
 * raw by /monitor/feedstock-map (PR #84), and planted forest, from the land
 * cover (lib/plantedForest). The first three are the route's whitelist:
 * subset herds (suino_matrizes, galinaceos_galinhas) and animal products are
 * left out there, so a subset is never summed with its total.
 *
 * Nothing here converts a value: the map shows the head count, the kilograms or
 * the volume as published, in their own unit.
 */
/** Not in /feedstock-map: it comes from /municipalities/land-cover, for SP and MG, signed in. */
export const PLANTED_FOREST = 'silviculture';

export const FEEDSTOCK_GROUPS = {
  herds: ['bovino', 'bubalino', 'caprino', 'ovino', 'equino', 'suino_total', 'galinaceos_total', 'codornas'],
  aquaculture: ['aquicultura_peixes', 'aquicultura_camarao', 'aquicultura_moluscos'],
  urban: ['rdo_rpu_coletado', 'esgoto_coletado', 'esgoto_tratado'],
  forest: [PLANTED_FOREST],
} as const;

export type FeedstockGroup = keyof typeof FEEDSTOCK_GROUPS;
export type FeedstockVariable = (typeof FEEDSTOCK_GROUPS)[FeedstockGroup][number];

export const FEEDSTOCK_VARIABLES: readonly FeedstockVariable[] = Object.values(FEEDSTOCK_GROUPS).flat();

export function isFeedstock(code: string | null | undefined): code is FeedstockVariable {
  return code != null && (FEEDSTOCK_VARIABLES as readonly string[]).includes(code);
}

export function feedstockGroup(variable: FeedstockVariable): FeedstockGroup {
  return (Object.keys(FEEDSTOCK_GROUPS) as FeedstockGroup[]).find((g) =>
    (FEEDSTOCK_GROUPS[g] as readonly string[]).includes(variable),
  ) as FeedstockGroup;
}

/** Who publishes the group: PPM (IBGE) for herds and aquaculture, SNIS for urban waste, MapBiomas for planted forest. */
export const feedstockSource = (variable: FeedstockVariable): 'ppm' | 'snis' | 'mapbiomas' => {
  const group = feedstockGroup(variable);
  return group === 'urban' ? 'snis' : group === 'forest' ? 'mapbiomas' : 'ppm';
};

/** The unit each variable is served in (PR #84's contract): head counts, kilograms, volume, mass. */
export const feedstockUnit = (variable: FeedstockVariable): 'head' | 'kg' | 'mil_m3' | 't' | 'ha' => {
  if (variable === PLANTED_FOREST) return 'ha';
  if (feedstockGroup(variable) === 'herds') return 'head';
  if (feedstockGroup(variable) === 'aquaculture') return 'kg';
  return variable === 'rdo_rpu_coletado' ? 't' : 'mil_m3';
};
