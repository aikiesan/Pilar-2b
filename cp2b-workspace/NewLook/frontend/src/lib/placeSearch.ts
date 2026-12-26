/**
 * The map's place search: Brazil, a region, a state or a municipality, by name,
 * by a state's two letters or by IBGE code. Names ignore case, accents and
 * punctuation, as in every other search of the site (lib/municipalitySearch).
 *
 * Places come best first: the exact name, letters or code, then the names that
 * start with the query, then those with a later word that does; country, then
 * regions, then states, in each. Municipalities follow the same order, the
 * names that tie by state: that is what tells the five Bom Jesus apart.
 */
import { BRAZIL_REGIONS, BRAZIL_STATES, getState, SCOPE_BRAZIL, type MapScope, type RegionId } from '@/data/brazilStates';
import { searchWords } from '@/lib/municipalitySearch';

export interface PlaceMunicipality {
  code: string;
  name: string;
}
export interface FoundPlace {
  kind: 'country' | 'region' | 'state';
  scope: MapScope;
}
export interface PlaceNames {
  country: string;
  regions: Record<RegionId, string>;
}

const NOTHING: { places: FoundPlace[]; municipalities: PlaceMunicipality[] } = { places: [], municipalities: [] };

/** 0 the whole name, 1 its start, 2 the start of a later word, null no match. */
function rankOf(name: string, query: string): number | null {
  const parts = searchWords(name);
  const whole = parts.join('');
  if (whole === query) return 0;
  if (whole.startsWith(query)) return 1;
  return parts.some((_, i) => i > 0 && parts.slice(i).join('').startsWith(query)) ? 2 : null;
}
const best = (ranks: (number | null)[]): number | null => ranks.reduce((a, b) => (a === null ? b : b === null ? a : Math.min(a, b)), null);

/** `scopes`: the only places on offer; every one of them when absent. */
export function searchPlaces(raw: string, cities: readonly PlaceMunicipality[], names: PlaceNames, scopes?: readonly MapScope[]) {
  const parts = searchWords(raw);
  if (parts.length === 0) return NOTHING;
  const query = parts.join('');
  const byCode = /^\d+$/.test(query);

  const places: (FoundPlace & { rank: number | null })[] = [
    { kind: 'country' as const, scope: SCOPE_BRAZIL, rank: best([rankOf(names.country, query), rankOf('Brasil', query)]) }, // i18n-exempt: found in both languages
    ...BRAZIL_REGIONS.map((r) => ({ kind: 'region' as const, scope: r.id as MapScope, rank: best([rankOf(names.regions[r.id], query), rankOf(r.nome, query)]) })),
    ...[...BRAZIL_STATES]
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      .map((s) => ({ kind: 'state' as const, scope: s.code, rank: s.sigla.toLowerCase() === query || s.code === query ? 0 : rankOf(s.nome, query) })),
  ];

  // "Bom Jesus RS": the last word may be the state, and may also be the start of the name's next word ("do Pa…").
  const last = parts[parts.length - 1];
  const inState = parts.length > 1 ? BRAZIL_STATES.find((s) => s.sigla.toLowerCase() === last)?.code : undefined;
  const nameOnly = parts.slice(0, -1).join('');
  const found = cities.flatMap((city) => {
    const rank = byCode
      ? city.code.startsWith(query) ? 0 : null
      : best([rankOf(city.name, query), inState && city.code.startsWith(inState) ? rankOf(city.name, nameOnly) : null]);
    return rank === null ? [] : [{ city, rank }];
  });
  const stateName = (code: string) => getState(code.slice(0, 2))?.nome ?? '';
  found.sort(
    (a, b) =>
      a.rank - b.rank ||
      (byCode ? a.city.code.localeCompare(b.city.code) : 0) ||
      a.city.name.localeCompare(b.city.name, 'pt-BR') ||
      stateName(a.city.code).localeCompare(stateName(b.city.code), 'pt-BR'),
  );

  return {
    places: places
      .filter((p): p is FoundPlace & { rank: number } => p.rank !== null && (!scopes || scopes.includes(p.scope)))
      .sort((a, b) => a.rank - b.rank)
      .map(({ kind, scope }) => ({ kind, scope })),
    municipalities: found.map((f) => f.city),
  };
}
