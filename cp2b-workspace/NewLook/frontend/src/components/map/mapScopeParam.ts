/**
 * Which place /map opens in, read from its link.
 *
 * - São Paulo (35) and the Minas Gerais pilot (31) carry the CP2B biomethane
 *   map. `?scope=sp`, `?scope=mg`, the UF codes and the siglas name them.
 * - Brazil (`br`, `brasil`), its five regions (`norte`, `nordeste`,
 *   `centro-oeste`, `sudeste`, `sul`) and the other 25 states (`pr`, or the UF
 *   code) carry the national bbp biomass map. They exist only while
 *   NEXT_PUBLIC_MONITOR_ENABLED is on (features/monitor/flags.ts); without it
 *   they open São Paulo. `se` is Sergipe and `sul` the region: a state is two
 *   letters, a region never is.
 * - A link that names no scope opens São Paulo, the project's main view (Lucas,
 *   2026-12-10; it opened Brazil from 2026-12-08), unless it points at a unit
 *   outside SP and MG: then that unit's state. An intermediate region, and
 *   SP or MG picked as one state among the 27, open Brazil, the only place that
 *   draws them.
 * - A link made before Brazil existed still opens where it was made: one that
 *   names no scope but carries a CP2B parameter (the view, the residues, the
 *   sector, the metric, an analysis, a tool, the old search, or a São Paulo or
 *   Minas Gerais municipality) opens São Paulo, as it always did.
 * - Anything else (the old national `?scope=brazil`, a typo) falls back to São
 *   Paulo, as before: Brazil is the bbp layer, not a wider CP2B payload.
 */
import { BRAZIL_STATES, getState, hasBiogas, isRegion, SAO_PAULO_UF, SCOPE_BRAZIL, type MapScope } from '@/data/brazilStates';

/** The query parameters only the CP2B map writes. Their presence marks a link made for SP or MG. */
export const CP2B_LINK_PARAMS = ['mode', 'r', 'type', 'metric', 'a', 'tool', 'q', 'view', 'by'] as const;

/** True when the link was made for the CP2B map (SP or MG), so it must not open in Brazil. */
export function isCp2bLink(search: URLSearchParams): boolean {
  if (CP2B_LINK_PARAMS.some((key) => search.has(key))) return true;
  const m = search.get('m')?.trim() ?? '';
  return hasBiogas(m.slice(0, 2));
}

const stateByLetters = (letters: string): MapScope | undefined =>
  BRAZIL_STATES.find((state) => state.sigla === letters.toUpperCase())?.code;

/** The place of the unit the link names (?area= or ?m=), when the CP2B map cannot show it. */
function scopeOfUnit(search: URLSearchParams): MapScope | null {
  const code = (search.get('area') ?? search.get('m') ?? '').trim();
  if (code.length < 2) return null;
  const letters = stateByLetters(code);
  if (letters) return hasBiogas(letters) ? SCOPE_BRAZIL : letters;
  const uf = code.slice(0, 2);
  if (hasBiogas(uf)) return null;
  return code.length === 7 && getState(uf) ? uf : SCOPE_BRAZIL;
}

/** What the URL writes for a scope: `br`, a region's name, or a state's two letters. */
export function scopeParamValue(scope: MapScope): string {
  if (scope === SCOPE_BRAZIL) return 'br';
  return isRegion(scope) ? scope : (getState(scope)?.sigla ?? 'SP').toLowerCase();
}

export function parseScopeParam(
  raw: string | null,
  search: URLSearchParams = new URLSearchParams(),
  brazilEnabled = false,
): MapScope {
  if (!raw || !raw.trim()) {
    // An old link to a Minas Gerais municipality opens the MG pilot, where its pick can be found.
    if (search.get('m')?.trim().startsWith('31')) return '31';
    return (brazilEnabled && !isCp2bLink(search) && scopeOfUnit(search)) || SAO_PAULO_UF;
  }
  const v = raw.trim().toLowerCase();
  const scope = v === 'br' || v === 'brasil' ? SCOPE_BRAZIL : isRegion(v) ? v : stateByLetters(v) ?? getState(v)?.code;
  if (scope === undefined || (!brazilEnabled && !hasBiogas(scope))) return SAO_PAULO_UF;
  return scope;
}
