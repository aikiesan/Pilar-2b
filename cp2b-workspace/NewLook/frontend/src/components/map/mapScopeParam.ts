/**
 * Which scope /map opens in, read from its link.
 *
 * - São Paulo (35) and the Minas Gerais pilot (31) carry the CP2B biomethane
 *   map. `?scope=sp`, `?scope=mg`, the UF codes and the siglas name them.
 * - Brazil (SCOPE_BRAZIL) carries the national bbp biomass map. It exists only
 *   while NEXT_PUBLIC_MONITOR_ENABLED is on (features/monitor/flags.ts);
 *   `?scope=br` and `?scope=brasil` name it. With the switch on it is also the
 *   scope of a link that names none (Lucas, 2026-12-08).
 * - A link made before Brazil existed still opens where it was made: one that
 *   names no scope but carries a CP2B parameter (the view, the residues, the
 *   sector, the metric, an analysis, a tool, the old search, or a São Paulo or
 *   Minas Gerais municipality) opens São Paulo, as it always did.
 * - Anything else (the old national `?scope=brazil`, another state) falls back
 *   to São Paulo, as before: Brazil is the bbp layer, not a wider CP2B payload.
 */
import { BRAZIL_STATES, SAO_PAULO_UF, SCOPE_BRAZIL, type MapScope } from '@/data/brazilStates';

/** The query parameters only the CP2B map writes. Their presence marks a link made for SP or MG. */
export const CP2B_LINK_PARAMS = ['mode', 'r', 'type', 'metric', 'a', 'tool', 'q'] as const;

const CP2B_UFS = new Set(['35', '31']);

/** True when the link was made for the CP2B map (SP or MG), so it must not open in Brazil. */
export function isCp2bLink(search: URLSearchParams): boolean {
  if (CP2B_LINK_PARAMS.some((key) => search.has(key))) return true;
  const m = search.get('m')?.trim() ?? '';
  return CP2B_UFS.has(m.slice(0, 2));
}

/** What the URL writes for a scope: `br`, `sp` or `mg`. */
export function scopeParamValue(scope: MapScope): string {
  if (scope === SCOPE_BRAZIL) return 'br';
  return scope === '31' ? 'mg' : 'sp';
}

export function parseScopeParam(
  raw: string | null,
  search: URLSearchParams = new URLSearchParams(),
  brazilEnabled = false,
): MapScope {
  if (!raw || !raw.trim()) {
    if (brazilEnabled && !isCp2bLink(search)) return SCOPE_BRAZIL;
    // An old link to a Minas Gerais municipality opens the MG pilot, where its pick can be found.
    return search.get('m')?.trim().startsWith('31') ? '31' : SAO_PAULO_UF;
  }
  const v = raw.trim().toLowerCase();
  if (v === 'br' || v === 'brasil') return brazilEnabled ? SCOPE_BRAZIL : SAO_PAULO_UF;
  if (v === 'sp') return SAO_PAULO_UF;
  if (v === 'mg') return '31';
  if (CP2B_UFS.has(v)) return v;
  const bySigla = BRAZIL_STATES.find((state) => CP2B_UFS.has(state.code) && state.sigla.toLowerCase() === v);
  if (bySigla) return bySigla.code;
  return SAO_PAULO_UF;
}
