// i18n-exempt-file: Brazilian state names are proper nouns, written the same in English.
/**
 * The places /map can be: Brazil, its five regions and its 27 states (UFs).
 *
 * São Paulo (35) is the project's research focus and the default scope. Each
 * entry carries a map center + zoom so switching scope reframes the view.
 * Whether a scope has the per-residue biomass breakdown is not stored here: the
 * map reads it from the data it receives (MapComponent's
 * availableResidueCategories).
 *
 * A municipality's UF is the first two digits of its 7-digit IBGE code, so no
 * separate `uf` field is needed on the features — `String(ibge_code).slice(0,2)`.
 */

export const SAO_PAULO_UF = '35';

/** Special scope value meaning "the whole country" (no UF filter). */
export const SCOPE_BRAZIL = 'BR';

/** A 2-digit UF code, a region's id, or SCOPE_BRAZIL. */
export type MapScope = string;

/**
 * The states whose biogas potential is calculated: they open the CP2B map, with
 * every tab. Any other place opens the Monitor. The dot in the place menu and
 * the panel's tabs read this list, so a new state is one more code here.
 */
export const BIOGAS_STATES: readonly MapScope[] = ['35', '31'];
export const hasBiogas = (scope: MapScope): boolean => BIOGAS_STATES.includes(scope);

export interface BrazilState {
  /** 2-digit IBGE UF code (matches the first two digits of the municipality code). */
  code: string;
  /** Two-letter abbreviation, e.g. "SP". */
  sigla: string;
  /** Full Portuguese name. */
  nome: string;
  /** Map center [lat, lng]. */
  center: [number, number];
  /** Leaflet zoom that frames the state reasonably. */
  zoom: number;
  /** The region it is in. */
  regiao: 'Norte' | 'Nordeste' | 'Centro-Oeste' | 'Sudeste' | 'Sul';
  /** How many municipalities it has (IBGE, the Monitor's own list of areas). */
  municipalities: number;
}

export type RegionId = 'norte' | 'nordeste' | 'centro-oeste' | 'sudeste' | 'sul';

export interface BrazilRegion {
  /** Its name in a link and in the API. */
  id: RegionId;
  /** First digit of every code in it. */
  prefix: string;
  nome: BrazilState['regiao'];
  center: [number, number];
  zoom: number;
}

/** In IBGE's usual order, north to south. */
export const BRAZIL_REGIONS: readonly BrazilRegion[] = [
  { id: 'norte', prefix: '1', nome: 'Norte', center: [-4.2, -59.5], zoom: 5 },
  { id: 'nordeste', prefix: '2', nome: 'Nordeste', center: [-9.7, -41.5], zoom: 5.4 },
  { id: 'centro-oeste', prefix: '5', nome: 'Centro-Oeste', center: [-15.7, -53.5], zoom: 5.4 },
  { id: 'sudeste', prefix: '3', nome: 'Sudeste', center: [-19.9, -46.3], zoom: 6 },
  { id: 'sul', prefix: '4', nome: 'Sul', center: [-28.2, -52.5], zoom: 6 },
];

// Center for the "all of Brazil" scope.
export const BRAZIL_CENTER: [number, number] = [-15.0, -53.0];
export const BRAZIL_ZOOM = 4;

export const BRAZIL_STATES: BrazilState[] = [
  // Norte
  { code: '11', sigla: 'RO', nome: 'Rondônia', center: [-10.9, -63.3], zoom: 6, regiao: 'Norte', municipalities: 52 },
  { code: '12', sigla: 'AC', nome: 'Acre', center: [-9.0, -70.5], zoom: 6, regiao: 'Norte', municipalities: 22 },
  { code: '13', sigla: 'AM', nome: 'Amazonas', center: [-4.5, -64.0], zoom: 5, regiao: 'Norte', municipalities: 62 },
  { code: '14', sigla: 'RR', nome: 'Roraima', center: [2.0, -61.4], zoom: 6, regiao: 'Norte', municipalities: 15 },
  { code: '15', sigla: 'PA', nome: 'Pará', center: [-4.0, -52.5], zoom: 5, regiao: 'Norte', municipalities: 144 },
  { code: '16', sigla: 'AP', nome: 'Amapá', center: [1.5, -51.8], zoom: 6, regiao: 'Norte', municipalities: 16 },
  { code: '17', sigla: 'TO', nome: 'Tocantins', center: [-10.2, -48.3], zoom: 6, regiao: 'Norte', municipalities: 139 },
  // Nordeste
  { code: '21', sigla: 'MA', nome: 'Maranhão', center: [-5.0, -45.3], zoom: 6, regiao: 'Nordeste', municipalities: 217 },
  { code: '22', sigla: 'PI', nome: 'Piauí', center: [-7.5, -42.7], zoom: 6, regiao: 'Nordeste', municipalities: 224 },
  { code: '23', sigla: 'CE', nome: 'Ceará', center: [-5.2, -39.5], zoom: 6, regiao: 'Nordeste', municipalities: 184 },
  { code: '24', sigla: 'RN', nome: 'Rio Grande do Norte', center: [-5.8, -36.6], zoom: 7, regiao: 'Nordeste', municipalities: 167 },
  { code: '25', sigla: 'PB', nome: 'Paraíba', center: [-7.2, -36.7], zoom: 7, regiao: 'Nordeste', municipalities: 223 },
  { code: '26', sigla: 'PE', nome: 'Pernambuco', center: [-8.4, -37.9], zoom: 6, regiao: 'Nordeste', municipalities: 185 },
  { code: '27', sigla: 'AL', nome: 'Alagoas', center: [-9.6, -36.6], zoom: 7, regiao: 'Nordeste', municipalities: 102 },
  { code: '28', sigla: 'SE', nome: 'Sergipe', center: [-10.6, -37.4], zoom: 7, regiao: 'Nordeste', municipalities: 75 },
  { code: '29', sigla: 'BA', nome: 'Bahia', center: [-12.5, -41.7], zoom: 5, regiao: 'Nordeste', municipalities: 417 },
  // Sudeste
  { code: '31', sigla: 'MG', nome: 'Minas Gerais', center: [-18.5, -44.5], zoom: 6, regiao: 'Sudeste', municipalities: 853 },
  { code: '32', sigla: 'ES', nome: 'Espírito Santo', center: [-19.6, -40.6], zoom: 7, regiao: 'Sudeste', municipalities: 78 },
  { code: '33', sigla: 'RJ', nome: 'Rio de Janeiro', center: [-22.2, -42.6], zoom: 7, regiao: 'Sudeste', municipalities: 92 },
  { code: '35', sigla: 'SP', nome: 'São Paulo', center: [-22.0, -48.5], zoom: 7, regiao: 'Sudeste', municipalities: 645 },
  // Sul
  { code: '41', sigla: 'PR', nome: 'Paraná', center: [-24.6, -51.6], zoom: 7, regiao: 'Sul', municipalities: 399 },
  { code: '42', sigla: 'SC', nome: 'Santa Catarina', center: [-27.2, -50.5], zoom: 7, regiao: 'Sul', municipalities: 295 },
  { code: '43', sigla: 'RS', nome: 'Rio Grande do Sul', center: [-29.8, -53.4], zoom: 6, regiao: 'Sul', municipalities: 497 },
  // Centro-Oeste
  { code: '50', sigla: 'MS', nome: 'Mato Grosso do Sul', center: [-20.5, -54.8], zoom: 6, regiao: 'Centro-Oeste', municipalities: 79 },
  { code: '51', sigla: 'MT', nome: 'Mato Grosso', center: [-13.0, -55.9], zoom: 5, regiao: 'Centro-Oeste', municipalities: 142 },
  { code: '52', sigla: 'GO', nome: 'Goiás', center: [-16.0, -49.6], zoom: 6, regiao: 'Centro-Oeste', municipalities: 246 },
  { code: '53', sigla: 'DF', nome: 'Distrito Federal', center: [-15.8, -47.8], zoom: 9, regiao: 'Centro-Oeste', municipalities: 1 },
];

const STATE_BY_CODE = new Map(BRAZIL_STATES.map((s) => [s.code, s]));

/** Look up a state by its 2-digit UF code. */
export function getState(code: string): BrazilState | undefined {
  return STATE_BY_CODE.get(code);
}

/** The UF code for a municipality, derived from its IBGE code (first 2 digits). */
export function ufOf(ibgeCode: string | number): string {
  return String(ibgeCode).slice(0, 2);
}

const REGION_BY_ID = new Map<string, BrazilRegion>(BRAZIL_REGIONS.map((r) => [r.id, r]));

export const isRegion = (scope: MapScope): scope is RegionId => REGION_BY_ID.has(scope);

/** The region itself, or the one a state is in; undefined for Brazil. */
export function regionOf(scope: MapScope): BrazilRegion | undefined {
  return REGION_BY_ID.get(scope) ?? (STATE_BY_CODE.has(scope) ? BRAZIL_REGIONS.find((r) => scope.startsWith(r.prefix)) : undefined);
}

/** What every IBGE code of the place starts with: nothing for Brazil. */
export const scopePrefix = (scope: MapScope): string =>
  scope === SCOPE_BRAZIL ? '' : REGION_BY_ID.get(scope)?.prefix ?? scope;

/** Whether a unit (by IBGE code) is in the place. */
export const inScope = (scope: MapScope, code: string): boolean => code.startsWith(scopePrefix(scope));

/** The states of a place, by name. */
export const statesOf = (scope: MapScope): BrazilState[] =>
  BRAZIL_STATES.filter((s) => inScope(scope, s.code)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

export const municipalitiesIn = (scope: MapScope): number => statesOf(scope).reduce((n, s) => n + s.municipalities, 0);
export const BRAZIL_MUNICIPALITIES = municipalitiesIn(SCOPE_BRAZIL);

/** A place narrower than the country, as the API filters it: a state's letters ("PR") or a region's id ("sul"). */
export const placeOfScope = (scope: MapScope): string | undefined => STATE_BY_CODE.get(scope)?.sigla ?? REGION_BY_ID.get(scope)?.id;

/** The Monitor API's filter for that place. */
export const placeParams = (place: string | undefined): { uf?: string; region?: string } =>
  place === undefined ? {} : isRegion(place) ? { region: place } : { uf: place };

/** Center + zoom for a scope value. */
export function scopeView(scope: MapScope): { center: [number, number]; zoom: number } {
  const place = STATE_BY_CODE.get(scope) ?? REGION_BY_ID.get(scope);
  return place ? { center: place.center, zoom: place.zoom } : { center: BRAZIL_CENTER, zoom: BRAZIL_ZOOM };
}
