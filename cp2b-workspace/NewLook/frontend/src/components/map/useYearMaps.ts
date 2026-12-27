'use client';

/**
 * The maps of one crop view that its years need: the year on screen with the
 * latest year's classes, the first year while the change is painted, and the
 * next one while the years play, so it is ready when its turn comes. First and
 * latest are the scope's own (dataYears). A year is asked for when it is
 * wanted, never all of them.
 */
import { useMemo, useState } from 'react';
import type { MapResponse } from '@/features/monitor/api/types';
import { useMapValues, useTimeseries, type MapRequest } from '@/features/monitor/api/queries';
import { dataYears, fixedClasses, latestFinal, seriesScope } from '@/lib/monitorYears';

/** What the reader is doing with the years. */
export interface YearMotion {
  /** The change between the first and the last year is painted. */
  change: boolean;
  /** The years are playing. */
  playing: boolean;
}
export const STILL: YearMotion = { change: false, playing: false };

/** The year after this one, only while they play. */
export const upcoming = (years: readonly number[], year: number | null, { playing }: YearMotion): number | null =>
  playing && year !== null ? (years.find((y) => y > year) ?? null) : null;

export function useYearMaps(
  release: number | null,
  request: MapRequest | null,
  years: readonly number[],
  preliminaryYears: readonly number[],
  motion: YearMotion,
) {
  const at = (year: number | null) => (request && year !== null ? { ...request, year } : null);
  useMapValues(release, at(upcoming(years, request?.year ?? null, motion)));
  // The same totals the panel shows (useMonitorYears): one request for both.
  const series = useTimeseries(release, request && { crop: request.crop, metric: request.metric, ...seriesScope(request.region ?? request.uf) });
  const points = series.data && (series.data.series.find((s) => s.source === request?.source)?.points ?? []);
  const own = dataYears(points, years, preliminaryYears);
  // Until the totals are in, only the year on screen can be the one asked for. Failed totals leave the years on offer.
  const national = latestFinal(years, preliminaryYears);
  const latest = useMapValues(release, at(!series.isLoading ? (own.last ?? national) : request?.year === national ? national : null));
  const first = useMapValues(release, at(motion.change && !series.isLoading ? own.first : null));
  const values = useMapValues(release, request);

  const failed = Boolean(latest.error);
  const fixed = useMemo(() => fixedClasses<MapResponse>(values.data, latest.data, failed), [values.data, latest.data, failed]);
  // Between two crops the classes may come after the values: what was painted stays until both are in.
  const [last, setLast] = useState(fixed);
  if (fixed && fixed !== last) setLast(fixed);
  const kept = request && values.data && last?.level === request.level && last.uf === request.uf && last.region === request.region && last.release_id === release ? last : undefined;
  const data = fixed ?? kept;

  return {
    ...values,
    data,
    /** `data` is still the pick before this one. */
    held: data !== undefined && data !== fixed,
    /** The years the change is between are on their way. */
    changeLoading: motion.change && request !== null && (series.isLoading || first.isLoading || first.isPlaceholderData || latest.isLoading || latest.isPlaceholderData),
    /** The year on screen is the one asked for. */
    settled: data !== undefined && data === fixed && !values.isPlaceholderData,
    first: first.isPlaceholderData ? undefined : first.data,
    latest: latest.isPlaceholderData ? undefined : latest.data,
  };
}
