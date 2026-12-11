/**
 * The feedstocks the Biomass Monitor bar paints besides the PAM crops: IBGE PPM
 * herd totals and aquaculture, and SNIS urban waste, per municipality, served
 * raw by /monitor/feedstock-map (PR #84). The list is the route's whitelist:
 * subset herds (suino_matrizes, galinaceos_galinhas) and animal products are
 * left out there, so a subset is never summed with its total.
 *
 * Nothing here converts a value: the map shows the head count, the kilograms or
 * the volume as published, in their own unit.
 */
export const FEEDSTOCK_GROUPS = {
  herds: ['bovino', 'bubalino', 'caprino', 'ovino', 'equino', 'suino_total', 'galinaceos_total', 'codornas'],
  aquaculture: ['aquicultura_peixes', 'aquicultura_camarao', 'aquicultura_moluscos'],
  urban: ['esgoto_coletado', 'esgoto_tratado', 'rdo_rpu_coletado'],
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

/** Who publishes the group: PPM (IBGE) for herds and aquaculture, SNIS for urban waste. */
export const feedstockSource = (variable: FeedstockVariable): 'ppm' | 'snis' =>
  feedstockGroup(variable) === 'urban' ? 'snis' : 'ppm';

/** The unit each variable is served in (PR #84's contract): head counts, kilograms, volume, mass. */
export const feedstockUnit = (variable: FeedstockVariable): 'head' | 'kg' | 'mil_m3' | 't' => {
  if (feedstockGroup(variable) === 'herds') return 'head';
  if (feedstockGroup(variable) === 'aquaculture') return 'kg';
  return variable === 'rdo_rpu_coletado' ? 't' : 'mil_m3';
};
