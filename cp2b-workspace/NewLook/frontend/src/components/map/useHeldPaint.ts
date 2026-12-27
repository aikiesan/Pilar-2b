'use client';

/**
 * What the Monitor painted stays until the next pick can take its place, with
 * its classes and, while the change is on, both of its years: one fade from
 * one crop, quantity, source or herd to the next, never by way of the
 * potential below. Whoever reads the paint reads this view, so its words are
 * always its own.
 *
 * Held only in the same place, division and release, and only while the next
 * is on its way: a failed request, or a map that stops showing the Monitor,
 * lets go.
 */
import { useState } from 'react';
import type { YearsOf } from './useMonitorYears';

type Painted = NonNullable<YearsOf['data']>;

/** The same crop, quantity and source, or the same feedstock: only its year may differ. */
const sameThing = (a: Painted, b: Painted): boolean =>
  'crop' in a ? 'crop' in b && a.crop === b.crop && a.metric === b.metric && a.source === b.source : 'variable' in b && a.variable === b.variable;

export function useHeldPaint(live: YearsOf | null, { place, level, shown, failed, changeLoading }: {
  /** The place on the map, and what it is divided by. */
  place: string;
  level: Painted['level'];
  /** The Monitor is what the map shows (not the ranking, nor the plant). */
  shown: boolean;
  failed: boolean;
  /** The change is on and its years are still on their way. */
  changeLoading: boolean;
}): { view: YearsOf | null; holding: boolean } {
  const [last, setLast] = useState<{ place: string; view: YearsOf; data: Painted } | null>(null);
  const fits = last !== null && last.place === place && last.data.level === level
    && (live?.release == null || last.view.release === null || last.view.release === live.release);
  const data = live?.data;
  const ready = data !== undefined && !(changeLoading && fits && !sameThing(last.data, data));
  const holding = live !== null && shown && !failed && !ready && fits;

  if (live && data && ready && shown) {
    if (last?.place !== place || last.data !== data || last.view.first !== live.first || last.view.latest !== live.latest) setLast({ place, view: live, data });
  } else if (last && !holding) setLast(null);

  return holding ? { view: last.view, holding } : { view: live, holding };
}
