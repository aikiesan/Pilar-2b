'use client';

/**
 * The Biomass Monitor bar's feedstock view: one IBGE PPM herd or aquaculture
 * variable, or one SNIS urban-waste variable, per municipality, in every scope.
 *
 * The data is national (/monitor/feedstock-map, PR #84), so one pick serves
 * SP, MG and Brasil alike and survives a scope switch. It is exclusive with a
 * crop: picking one clears the other (the caller does that). Nothing is asked
 * until a variable is picked or a link names one.
 *
 * The pick lives in the URL as `feed` and `feed_year`, apart from the crop's
 * `crop`/`year`, which Brasil also writes. Years come from the answer: the first
 * request leaves the year out (the API's last non-preliminary year) and returns
 * every year the variable has; a picked year outside them falls back to that.
 * Values are served raw and never computed here.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFeedstockMap } from '@/features/monitor/api/queries';
import { isFeedstock, type FeedstockVariable } from '@/lib/feedstock';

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

export function useFeedstockView(enabled: boolean, initialSearch: string) {
  const [raw, setRaw] = useState<FeedstockPick>(() => (enabled ? pickFromSearch(initialSearch) : NONE));
  const active = enabled && raw.variable !== null;

  // The variable's latest year, and with it every year it has.
  const latest = useFeedstockMap(active ? { variable: raw.variable as string } : null);
  const years = useMemo(() => latest.data?.years ?? [], [latest.data]);
  const year = raw.year !== null && years.includes(raw.year) ? raw.year : latest.data?.year ?? null;
  const picked = useFeedstockMap(
    active && latest.data && year !== null && year !== latest.data.year ? { variable: raw.variable as string, year } : null,
  );
  const map = year !== null && year === latest.data?.year ? latest : picked;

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

  return {
    active,
    pick,
    set,
    clear,
    years,
    /** The painted answer (values, breaks, unit, source), once it is in. */
    data: active ? map.data : undefined,
    loading: active && (latest.isLoading || map.isLoading),
    error: active ? (latest.error ?? map.error ?? null) : null,
  };
}

export type FeedstockView = ReturnType<typeof useFeedstockView>;
