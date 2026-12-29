/**
 * The one set of symbols of the map's layers, for the list in the panel, the
 * marks on the map and the legend, so the three can never disagree: a coloured
 * round pin with a white icon for a plant, a rounded square for a point of the
 * gas network, a line or an area chip in the layer's own colour.
 *
 * The icons are lucide's (ISC licence), kept as their paths because Leaflet
 * takes a marker's picture as text.
 */
const ICONS = {
  Flame: '<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/>',
  Fuel: '<path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5"/><path d="M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16"/><path d="M2 21h13"/><path d="M3 9h11"/>',
  Zap: '<path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z"/>',
  Droplets: '<path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z"/><path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"/>',
  Beef: '<path d="M16.4 13.7A6.5 6.5 0 1 0 6.28 6.6c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c4 0 8.4-1.8 11.4-4.3"/><path d="m18.5 6 1.754 3.5a6.48 6.48 0 0 1-1.854 8.2C15.4 20.2 11 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5"/><circle cx="12.5" cy="8.5" r="2.5"/>',
  Signpost: '<path d="M12 13v8"/><path d="M12 3v3"/><path d="M18.172 6a2 2 0 0 1 1.414.586l2.06 2.06a1.207 1.207 0 0 1 0 1.708l-2.06 2.06a2 2 0 0 1-1.414.586H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/>',
  Gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  Factory: '<path d="M12 16h.01"/><path d="M16 16h.01"/><path d="M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a.5.5 0 0 0-.769-.422l-4.462 2.844A.5.5 0 0 1 15 10.5v-2a.5.5 0 0 0-.769-.422L9.77 10.922A.5.5 0 0 1 9 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><path d="M8 16h.01"/>',
} as const;

export type LayerSymbol =
  | { kind: 'pin' | 'square'; color: string; icon: string; /** Dark icon, for a pin too light for white. */ ink?: boolean }
  | { kind: 'line'; color: string; dash?: string }
  | { kind: 'area'; color: string };

export const LAYER_SYMBOLS: Record<string, LayerSymbol> = {
  biogas_plant: { kind: 'pin', color: '#1F8A4C', icon: ICONS.Flame },
  ethanol_plant: { kind: 'pin', color: '#8648A3', icon: ICONS.Fuel },
  biomass_thermal_plant: { kind: 'pin', color: '#B85B0C', icon: ICONS.Zap },
  biodiesel_plant: { kind: 'pin', color: '#7A5A50', icon: ICONS.Droplets },
  slaughterhouse: { kind: 'pin', color: '#B22222', icon: ICONS.Beef },
  gas_delivery_point: { kind: 'square', color: '#0A7AAE', icon: ICONS.Signpost },
  compression_station: { kind: 'square', color: '#6D4BC0', icon: ICONS.Gauge },
  gas_processing_unit: { kind: 'square', color: '#0F766E', icon: ICONS.Factory },
  substation: { kind: 'pin', color: '#F2C200', icon: ICONS.Zap, ink: true },
  etes: { kind: 'pin', color: '#3A76A8', icon: ICONS.Droplets },
  // Only a subtype of the old São Paulo plants file, never a layer of its own.
  biomethane: { kind: 'pin', color: '#2B6CB0', icon: ICONS.Flame },
  gas_pipeline_transport: { kind: 'line', color: '#D9480F' },
  gas_pipeline_distribution: { kind: 'line', color: '#D9480F', dash: '4 2.5' },
  gas_pipeline_outflow: { kind: 'line', color: '#A65E2E', dash: '1.5 2.5' },
  transmission_line: { kind: 'line', color: '#C79A00' },
  highway_federal: { kind: 'line', color: '#334155' },
  highway_state: { kind: 'line', color: '#7B8A99' },
  railways: { kind: 'line', color: '#8B4513' },
  municipalities: { kind: 'area', color: '#54666E' },
  'mg-beta': { kind: 'area', color: '#B45309' },
  'intermediate-regions': { kind: 'area', color: '#1E3E4C' },
  mapbiomas: { kind: 'area', color: '#5E8C31' },
  protected_area_state: { kind: 'area', color: '#166534' },
  indigenous_territory: { kind: 'area', color: '#92400E' },
  settlement: { kind: 'area', color: '#B4532A' },
};

/** The symbol as SVG text, 18 px, the same in the list, the legend and on the map; empty for a layer without one. */
export function symbolSvg(id: string): string {
  const s = LAYER_SYMBOLS[id];
  if (!s) return '';
  const open = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" aria-hidden="true" ';
  if (s.kind === 'line') {
    return `${open}viewBox="0 0 18 18"><path d="M1 9h16" stroke="${s.color}" stroke-width="2.5"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/></svg>`;
  }
  if (s.kind === 'area') {
    return `${open}viewBox="0 0 18 18"><rect x="2.5" y="3.5" width="13" height="11" rx="2" fill="${s.color}" fill-opacity=".22" stroke="${s.color}" stroke-width="1.5"/></svg>`;
  }
  const shape =
    s.kind === 'pin'
      ? `<circle cx="16" cy="16" r="14.5" fill="${s.color}" stroke="#fff" stroke-width="2"/>`
      : `<rect x="1.5" y="1.5" width="29" height="29" rx="6" fill="${s.color}" stroke="#fff" stroke-width="2"/>`;
  return `${open}viewBox="0 0 32 32">${shape}<g transform="translate(7 7) scale(.75)" fill="none" stroke="${s.ink ? '#1E3E4C' : '#fff'}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${s.icon}</g></svg>`;
}

/** A line layer's colour and dashes on the map, those of its swatch. */
export function layerLineStyle(id: string): { color: string; dashArray?: string } {
  const s = LAYER_SYMBOLS[id];
  return { color: s.color, ...(s.kind === 'line' && s.dash ? { dashArray: s.dash } : {}) };
}
