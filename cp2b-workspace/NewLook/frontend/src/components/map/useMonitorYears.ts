'use client';

/**
 * The years of whatever the Monitor paints, in one shape for the panel, the
 * legend and the cards: the scope's total of each year (a state's, a region's, Brazil's),
 * the bars, and the change between the first and the last.
 *
 * Totals are served (/timeseries for a crop, one source only; the feedstocks'
 * /feedstock-timeseries), never added up from maps. Planted forest has no
 * series: its total is the sum of the painted state, and it keeps the arrows.
 *
 * An SNIS total sums whoever answered that year, and the answers grew by a
 * third since 2014: it is given with how many answered, never compared.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { FeedstockMapResponse, MapResponse } from '@/features/monitor/api/types';
import { useFeedstockSeries, useTimeseries } from '@/features/monitor/api/queries';
import { PLANTED_FOREST } from '@/lib/feedstock';
import { barsOf, change, changeMap, dataYears, seriesScope, type YearPoint } from '@/lib/monitorYears';

type Painted = MapResponse | FeedstockMapResponse;

/** What is painted, from the view that paints it. */
export interface YearsOf {
  /** null for a feedstock, which has no release. */
  release: number | null;
  /** The map on screen, and the two the change is between. */
  data: Painted | undefined;
  first: Painted | undefined;
  latest: Painted | undefined;
  years: readonly number[];
  preliminaryYears: readonly number[];
}

/** Answered, with no series from this source. */
const NO_POINTS: readonly YearPoint[] = [];

export function useMonitorYears(view: YearsOf | null, place: string | undefined, changeOn: boolean) {
  const data = view?.data;
  const crop = data && 'crop' in data ? data : undefined;
  const variable = data && 'variable' in data ? data.variable : undefined;
  const served = variable !== undefined && variable !== PLANTED_FOREST;
  const scope = seriesScope(place);
  const release = view?.release ?? null;

  const request = crop && { crop: crop.crop, metric: crop.metric };
  const cropOwn = useTimeseries(release, request ? { ...request, ...scope } : null);
  const cropCountry = useTimeseries(release, request && place ? { ...request, level: 'brazil', code: 'BR' } : null);
  const feedOwn = useFeedstockSeries(served ? { variable, ...scope } : null);
  const feedCountry = useFeedstockSeries(served && place ? { variable, level: 'brazil', code: 'BR' } : null);

  const source = crop?.source;
  const own: readonly YearPoint[] | undefined = served ? feedOwn.data?.points : cropOwn.data && (cropOwn.data.series.find((s) => s.source === source)?.points ?? NO_POINTS);
  const country: readonly YearPoint[] | undefined = served ? feedCountry.data?.points : cropCountry.data?.series.find((s) => s.source === source)?.points;
  const years = view?.years;
  const bars = useMemo(() => (years ? barsOf(own, years) : []), [own, years]);

  const ends = dataYears(own, years ?? [], view?.preliminaryYears ?? []);
  const span = ends.first !== null && ends.last !== null && ends.first < ends.last ? ([ends.first, ends.last] as const) : null;
  // With fewer than two years of its own the state has no change to show: the year on screen stays.
  const changing = changeOn && span !== null;
  const year = changing ? ends.last : (data?.year ?? null);
  const at = (points: readonly YearPoint[] | undefined, y: number | null) => points?.find((p) => p.year === y)?.value ?? null;
  const forestSum = useMemo(() => {
    if (variable !== PLANTED_FOREST || !data) return null;
    const values = Object.values(data.values).filter((v) => v !== null);
    // No municipality with a value is "no data", not a sum of zero.
    return values.length > 0 ? values.reduce((sum, v) => sum + v, 0) : null;
  }, [variable, data]);
  const value = forestSum ?? at(own, year);
  const partial = served && feedOwn.data?.source === 'snis';
  const reported = partial ? (feedOwn.data?.points.find((p) => p.year === year)?.reported ?? null) : null;
  const whole = partial ? null : at(country, year);
  const base = bars.find((b) => b.value !== null) ?? null;
  const since = !partial && base && year !== null && year > base.year ? change(base.value, value) : null;

  const { first, latest } = view ?? {};
  const changed = useMemo(() => (changing && first && latest ? changeMap(first, latest) : undefined), [changing, first, latest]);

  return {
    bars,
    /** The totals are still on their way: the bars keep their room. */
    loading: Boolean(request || served) && (served ? feedOwn.isLoading : cropOwn.isLoading),
    unit: data?.unit ?? '',
    /** Each year sums only the cities that answered: its bars do not compare. */
    partial,
    year,
    total: value === null || year === null ? null : { value, since: since?.percent ?? null, sinceYear: base?.year ?? null, share: whole && value !== null ? value / whole : null, reported },
    /** The two years the change is between, when the view has two. */
    span,
    changed,
  };
}

export type MonitorYears = ReturnType<typeof useMonitorYears>;

/** How long each year stays on screen while they play. */
export const YEAR_MS = 900;

/**
 * Plays the years: once the one on screen is painted and has been seen, the
 * next with data; after the last, it stops.
 */
export function useYearPlayer({ playing, settled, year, next, onYear, onStop }: {
  playing: boolean;
  /** The map on screen is the year asked for. */
  settled: boolean;
  year: number | null;
  next: number | null;
  onYear: (year: number) => void;
  onStop: () => void;
}) {
  const act = useRef({ onYear, onStop });
  useEffect(() => {
    act.current = { onYear, onStop };
  });
  useEffect(() => {
    if (!playing || !settled) return;
    if (next === null) {
      act.current.onStop();
      return;
    }
    const timer = window.setTimeout(() => act.current.onYear(next), YEAR_MS);
    return () => window.clearTimeout(timer);
  }, [playing, settled, year, next]);
}
