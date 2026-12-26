/**
 * The years a place has a crop in, from the source on screen (/monitor/place-crops).
 * The satellite covers fewer years than the declared numbers, and not the same ones in
 * every state: cotton is declared to 2025 in São Paulo and mapped there in two years only.
 */
import type { Crop, Metric, PlaceCropsResponse } from '@/features/monitor/api/types';
import { yearsFor, type MonitorState } from '@/features/monitor/lib/state';

type Source = 'pam' | 'mapbiomas';

/** The first and the last year of one source there; undefined when the answer does not say. */
function rangeOf(here: PlaceCropsResponse | undefined, crop: string | undefined, source: Source): [number, number] | null | undefined {
  const own = here?.crops.find((c) => c.code === crop);
  if (!own) return undefined;
  // An API older than the page tells the two sources together.
  return own.sources ? own.sources[source] : own.years;
}

/** Whether the satellite counts this crop's area, in this place when it is known. Production and residue are never shown from it on /map. */
export const satelliteArea = (crop: Pick<Crop, 'code' | 'has_observed'> | undefined, qty: Metric, here?: PlaceCropsResponse): boolean =>
  qty === 'area' && (crop?.has_observed ?? false) && rangeOf(here, crop?.code, 'mapbiomas') !== null;

/** The years the place has the crop in, of those on offer for the view. */
export function yearsIn(here: PlaceCropsResponse | undefined, crop: Crop | undefined, state: MonitorState, preliminary: number[]): number[] {
  const years = yearsFor(crop, state, preliminary);
  const range = rangeOf(here, crop?.code, state.source === 'mapbiomas' ? 'mapbiomas' : 'pam');
  if (range === undefined) return years;
  return range ? years.filter((y) => y >= range[0] && y <= range[1]) : [];
}

/** The view on a year the place has data in: its own year, or else the last one. Unchanged where it has none. */
export function onPlaceYear(state: MonitorState, years: readonly number[]): MonitorState {
  if (years.length === 0 || (state.year !== null && years.includes(state.year))) return state;
  return { ...state, year: years[years.length - 1] };
}
