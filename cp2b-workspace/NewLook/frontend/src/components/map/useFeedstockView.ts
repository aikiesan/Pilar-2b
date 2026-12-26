'use client';

/**
 * The Biomass Monitor bar's feedstock view: one IBGE PPM herd or aquaculture
 * variable, or one SNIS urban-waste variable, per municipality, in every scope.
 *
 * The data is national (/monitor/feedstock-map, PR #84), asked for the state or
 * region in view, whose classes it then has, or for the country; one pick serves
 * every scope and survives a scope switch. Planted forest is the exception: it
 * comes from the land cover (lib/plantedForest), for SP and MG and a signed-in
 * reader; elsewhere the pick waits and `off` says why. It is exclusive with a
 * crop: picking one clears the other (the caller does that). While the account is
 * still being checked a planted-forest link keeps its pick and its URL, and
 * paints nothing. Nothing is asked
 * until a variable is picked or a link names one.
 *
 * The pick lives in the URL as `feed` and `feed_year`, apart from the crop's
 * `crop`/`year`, which Brasil also writes. Years come from the answer: the first
 * request leaves the year out (the API's last non-preliminary year) and returns
 * every year the variable has; a picked year outside them falls back to that.
 * Values are served raw and never computed here.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFeedstockMap, useFeedstockSeries } from '@/features/monitor/api/queries';
import { useMunicipalityLandCover } from '@/hooks/useGeospatialData';
import { useMapToolAccess } from '@/lib/mapToolAccess';
import { placeParams } from '@/data/brazilStates';
import { isFeedstock, PLANTED_FOREST, type FeedstockVariable } from '@/lib/feedstock';
import { LATEST_LAND_COVER_YEAR } from '@/lib/landCover';
import { plantedForestMap } from '@/lib/plantedForest';
import { dataYears, firstBarYear, fixedClasses, seriesScope } from '@/lib/monitorYears';
import { STILL, upcoming, type YearMotion } from './useYearMaps';

export interface FeedstockPick {
  variable: FeedstockVariable | null;
  year: number | null;
}

const NONE: FeedstockPick = { variable: null, year: null };
export const FEEDSTOCK_PARAMS = ['feed', 'feed_year'] as const;

function pickFromSearch(search: string): FeedstockPick {
  const params = new URLSearchParams(search);
  const variable = params.get('feed');
  if (!isFeedstock(variable)) return NONE;
  const year = Number(params.get('feed_year'));
  return { variable, year: Number.isInteger(year) && year > 0 ? year : null };
}

function writePickUrl(pick: FeedstockPick): void {
  if (typeof window === 'undefined') return;
  const current = window.location.search.replace(/^\?/, '');
  const search = new URLSearchParams(current);
  FEEDSTOCK_PARAMS.forEach((key) => search.delete(key));
  if (pick.variable) {
    search.set('feed', pick.variable);
    if (pick.year !== null) search.set('feed_year', String(pick.year));
  }
  const query = search.toString();
  if (query !== current) {
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }
}

/** Why a variable cannot be painted now. */
export type FeedstockOff = 'sign_in' | 'pending' | 'scope';

/** The planted hectares of the state, asked for only while picked. */
function usePlantedForest(place: string | undefined, wantedYear: number | null, picked: boolean, motion: YearMotion) {
  const access = useMapToolAccess();
  // The land cover is served for these two alone.
  const uf = place === 'SP' || place === 'MG' ? place : undefined;
  const off: FeedstockOff | undefined = !uf ? 'scope' : access === 'pending' || access === 'sign_in' ? access : undefined;
  const checking = picked && !off && access === 'loading';
  const on = picked && access === 'allowed' && !off;
  const latest = useMunicipalityLandCover(LATEST_LAND_COVER_YEAR, on);
  const years = latest.data?.available ? latest.data.years : [];
  const year = wantedYear !== null && years.includes(wantedYear) ? wantedYear : LATEST_LAND_COVER_YEAR;
  const other = useMunicipalityLandCover(year, on && years.length > 0 && year !== LATEST_LAND_COVER_YEAR);
  const answer = year === LATEST_LAND_COVER_YEAR ? latest : other;
  const base = useMunicipalityLandCover(firstBarYear(years) ?? LATEST_LAND_COVER_YEAR, on && motion.change && years.length > 0);
  const latestMap = useMemo(() => (on && uf ? plantedForestMap(latest.data, uf) : undefined), [on, uf, latest.data]);
  const data = useMemo(
    () => (on && uf ? fixedClasses(year === LATEST_LAND_COVER_YEAR ? latestMap : plantedForestMap(answer.data, uf), latestMap) : undefined),
    [on, uf, year, answer.data, latestMap],
  );
  const first = useMemo(() => (on && uf && motion.change ? plantedForestMap(base.data, uf) : undefined), [on, uf, motion.change, base.data]);
  return { off, years, year: data ? year : null, data, first, latest: latestMap, changeLoading: on && motion.change && base.isLoading, loading: checking || (on && answer.isLoading), error: on ? (answer.error as Error | null) : null };
}

export function useFeedstockView(enabled: boolean, initialSearch: string, place?: string, motion: YearMotion = STILL) {
  const [raw, setRaw] = useState<FeedstockPick>(() => (enabled ? pickFromSearch(initialSearch) : NONE));
  const isForest = raw.variable === PLANTED_FOREST;
  const forest = usePlantedForest(place, raw.year, enabled && isForest, motion);
  const active = enabled && raw.variable !== null && !(isForest && forest.off);
  const served = active && !isForest;

  const within = useMemo(() => placeParams(place), [place]);
  // The variable's latest year, and with it every year it has.
  const latest = useFeedstockMap(served ? { variable: raw.variable as string, ...within } : null);
  const servedYears = useMemo(() => latest.data?.years ?? [], [latest.data]);
  const years = isForest ? forest.years : servedYears;
  const year = isForest ? forest.year : raw.year !== null && years.includes(raw.year) ? raw.year : latest.data?.year ?? null;
  const picked = useFeedstockMap(
    served && latest.data && year !== null && year !== latest.data.year ? { variable: raw.variable as string, year, ...within } : null,
  );
  const map = year !== null && year === latest.data?.year ? latest : picked;
  // The scope's own first year, for the change; and the next one, while they play.
  const series = useFeedstockSeries(served && motion.change ? { variable: raw.variable as string, ...seriesScope(place) } : null);
  const at = (wanted: number | null) => (served && latest.data && wanted !== null ? { variable: raw.variable as string, year: wanted, ...within } : null);
  const first = useFeedstockMap(at(motion.change && !series.isLoading ? dataYears(series.data?.points, years, []).first : null));
  useFeedstockMap(at(upcoming(years, year, motion)));
  // Every year wears the latest year's classes.
  const painted = useMemo(() => fixedClasses(map.data, latest.data), [map.data, latest.data]);

  const pick: FeedstockPick = useMemo(() => ({ variable: active ? raw.variable : null, year: active ? year : null }), [active, raw.variable, year]);

  useEffect(() => {
    if (!enabled) return;
    if (!pick.variable) writePickUrl(NONE);
    else if (pick.year !== null) writePickUrl(pick);
  }, [enabled, pick]);

  const set = useCallback(
    (patch: Partial<FeedstockPick>) => {
      if (!enabled) return;
      setRaw((prev) => ({ ...prev, ...patch }));
    },
    [enabled],
  );
  const clear = useCallback(() => setRaw(NONE), []);
  /** Back and Forward: the pick as that link names it, or none. */
  const restore = useCallback((search: string) => setRaw(enabled ? pickFromSearch(search) : NONE), [enabled]);

  return {
    active,
    pick,
    /** A variable is chosen, painted here or not (planted forest waits for a state that has it). */
    chosen: enabled && raw.variable !== null,
    set,
    clear,
    restore,
    years,
    /** The variables that cannot be painted now, and why. */
    off: (forest.off ? { [PLANTED_FOREST]: forest.off } : {}) as Partial<Record<FeedstockVariable, FeedstockOff>>,
    /** The painted answer (values, breaks, unit, source), once it is in. */
    data: isForest ? forest.data : active ? painted : undefined,
    /** The scope's first year, only while the change is painted, and the latest year. */
    first: isForest ? forest.first : active && !first.isPlaceholderData ? first.data : undefined,
    latest: isForest ? forest.latest : active ? latest.data : undefined,
    /** The years the change is between are on their way. */
    changeLoading: isForest ? forest.changeLoading : served && motion.change && (series.isLoading || first.isLoading || first.isPlaceholderData || latest.isLoading),
    loading: isForest ? forest.loading : active && (latest.isLoading || map.isLoading),
    error: isForest ? forest.error : active ? (latest.error ?? map.error ?? null) : null,
  };
}

export type FeedstockView = ReturnType<typeof useFeedstockView>;
