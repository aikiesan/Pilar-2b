/**
 * The Monitor's years on /map: the bars under "Ano", the classes that stay
 * fixed while the year changes, and the change between the first and the last
 * year. Plain rules over served values; the only arithmetic is a difference, a
 * percentage and the limits of the change's classes, which no route serves.
 */
import { isRegion } from '@/data/brazilStates';
import { NO_DATA_FILL } from '@/lib/mapMetrics';

/** The bars and "desde 2014" start here. Earlier years stay on the Monitor's own page. */
export const FIRST_BAR_YEAR = 2014;

export interface YearPoint {
  year: number;
  value: number | null;
  preliminary?: boolean;
}
export interface YearBar {
  year: number;
  /** null: no data that year. */
  value: number | null;
  /** The bar's height over the tallest one's, from zero; null without data. */
  share: number | null;
}

/** One bar for each year the view offers from 2014; nothing to draw with fewer than two years of data. */
export function barsOf(points: readonly YearPoint[] | undefined, years: readonly number[]): YearBar[] {
  if (!points) return [];
  const byYear = new Map(points.map((p) => [p.year, p.value]));
  const drawn = years.filter((y) => y >= FIRST_BAR_YEAR).map((year) => ({ year, value: byYear.get(year) ?? null }));
  const known = drawn.filter((b) => b.value !== null);
  if (known.length < 2) return [];
  const top = Math.max(...known.map((b) => b.value as number)) || 1;
  return drawn.map((b) => ({ ...b, share: b.value === null ? null : b.value / top }));
}

/** The year the classes are cut on: the last one that is not preliminary. */
export function latestFinal(years: readonly number[], preliminary: readonly number[]): number | null {
  const final = years.filter((y) => !preliminary.includes(y));
  return (final.length > 0 ? final : years).at(-1) ?? null;
}

/** The first year of the bars. */
export const firstBarYear = (years: readonly number[]): number | null => years.find((y) => y >= FIRST_BAR_YEAR) ?? null;

/** Whose totals are read: the place in view ("PR", "sul"), or the country. */
export const seriesScope = (place: string | undefined) =>
  !place
    ? ({ level: 'brazil', code: 'BR' } as const)
    : isRegion(place) ? ({ level: 'region', code: place } as const) : ({ level: 'uf', code: place } as const);

/**
 * The first and the last year the scope itself has a value in: `years` are the
 * country's, and a state may start later or stop earlier (cotton by satellite in
 * São Paulo). Both null where it has none. Without totals to read (planted
 * forest, or while they load) it is the years on offer.
 */
export function dataYears(points: readonly YearPoint[] | undefined, years: readonly number[], preliminary: readonly number[]): { first: number | null; last: number | null } {
  const has = points && new Set(points.filter((p) => p.value !== null).map((p) => p.year));
  const known = has ? years.filter((y) => has.has(y)) : years;
  return { first: firstBarYear(known), last: latestFinal(known, preliminary) };
}

/** The next year with data in that direction, or null at the end. */
export function nextYear(bars: readonly YearBar[], year: number | null, step: 1 | -1 = 1): number | null {
  const known = bars.filter((b) => b.value !== null).map((b) => b.year);
  const from = year ?? 0;
  return (step === 1 ? known.find((y) => y > from) : known.filter((y) => y < from).at(-1)) ?? null;
}

/** last − first, and the share of the first it is; no percentage from zero. */
export function change(first: number | null | undefined, last: number | null | undefined): { amount: number; percent: number | null } | null {
  if (typeof first !== 'number' || typeof last !== 'number') return null;
  return { amount: last - first, percent: first === 0 ? null : last / first - 1 };
}

interface Classed {
  crop?: string;
  metric?: string;
  source?: string;
  variable?: string;
  breaks: unknown;
}

/**
 * The year's map with the latest year's classes, so a new colour is a new
 * value. While the latest year loads there is nothing to paint; if it failed,
 * the year keeps the classes it was served with.
 */
export function fixedClasses<M extends Classed>(map: M | undefined, latest: M | undefined, failed = false): M | undefined {
  if (!map) return undefined;
  if (!latest) return failed ? map : undefined;
  const same = (['crop', 'metric', 'source', 'variable'] as const).every((key) => map[key] === latest[key]);
  if (!same) return undefined;
  return map === latest ? map : { ...map, breaks: latest.breaks };
}

/** Teal to brown, apart for every kind of colour vision. */
export const CHANGE_COLORS = { up2: '#0b6b60', up1: '#8ccfc3', same: '#f3f1ea', down1: '#f0b26b', down2: '#a6500b' } as const;
export type ChangeClass = keyof typeof CHANGE_COLORS;

export interface ChangeMap {
  /** last − first by code; null when either year has no value. */
  values: Record<string, number | null>;
  /** Where "about the same" ends and "a lot" starts, both ways; null when too few changed to cut classes. */
  limits: [number, number] | null;
}

interface Values {
  values: Record<string, number | null>;
  /** Set on a feedstock map, whose zeros are the source's own (lib/cropClasses). */
  variable?: string;
}

/** Two significant digits: the legend's number is the limit itself. */
const round2 = (x: number) => Number(x.toPrecision(2));

/**
 * The change of each place. A place missing from either year is grey: a survey
 * that did not reach it is not a fall to zero. In a crop a zero is read as
 * missing too, since bbp drops the rows that are zero in every source.
 */
export function changeMap(first: Values, last: Values): ChangeMap {
  const known = (map: Values, code: string) => {
    const value = map.values[code];
    return typeof value === 'number' && (value !== 0 || map.variable !== undefined) ? value : null;
  };
  const values = Object.fromEntries(
    Object.keys(last.values).map((code) => [code, change(known(first, code), known(last, code))?.amount ?? null]),
  );
  // Three in ten of those that changed are "about the same", two in ten "a lot".
  const sizes = Object.values(values).filter((v): v is number => v !== null && v !== 0).map(Math.abs).sort((a, b) => a - b);
  const at = (q: number) => round2(sizes[Math.floor(q * (sizes.length - 1))]);
  const limits: [number, number] | null = sizes.length >= 5 ? [at(0.3), at(0.8)] : null;
  return { values, limits: limits && limits[0] < limits[1] ? limits : null };
}

function classOf(value: number, limits: ChangeMap['limits']): ChangeClass {
  const size = Math.abs(value);
  if (value === 0 || (limits && size < limits[0])) return 'same';
  const strong = limits !== null && size >= limits[1];
  return value > 0 ? (strong ? 'up2' : 'up1') : strong ? 'down2' : 'down1';
}

export const changeFillFor = (map: ChangeMap) => (code: string): string => {
  const value = map.values[code];
  return typeof value === 'number' ? CHANGE_COLORS[classOf(value, map.limits)] : NO_DATA_FILL;
};

/** The change's legend, from the largest rise to the largest fall, then grey. */
export function changeLegendRows(map: ChangeMap): { kind: ChangeClass | 'novalue'; color: string }[] {
  const kinds = (Object.keys(CHANGE_COLORS) as ChangeClass[]).filter((k) => map.limits !== null || !k.endsWith('2'));
  return [...kinds.map((kind) => ({ kind, color: CHANGE_COLORS[kind] })), { kind: 'novalue', color: NO_DATA_FILL }];
}

export interface PlaceValue {
  code: string;
  value: number;
}
const sorted = (values: Record<string, number | null>): PlaceValue[] =>
  Object.entries(values)
    .filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] !== 0)
    .map(([code, value]) => ({ code, value }))
    .sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));

export const largest = (values: Record<string, number | null>, n: number): PlaceValue[] => sorted(values).filter((p) => p.value > 0).slice(0, n);

export function movers(values: Record<string, number | null>, n: number): { up: PlaceValue[]; down: PlaceValue[] } {
  const all = sorted(values);
  return { up: all.filter((p) => p.value > 0).slice(0, n), down: all.filter((p) => p.value < 0).reverse().slice(0, n) };
}
