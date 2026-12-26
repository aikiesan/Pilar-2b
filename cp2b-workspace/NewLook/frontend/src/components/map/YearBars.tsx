'use client';

/**
 * The years of the Monitor as small bars from zero, one a year. In the panel a
 * bar sets the year (a radio group: arrows, Home and End move it) and the years
 * can play; in the place card, and while the map shows the change, the bars are
 * only a picture. A year without data keeps its place, empty.
 */
import type { KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Play, Square } from 'lucide-react';
import { prefersReducedMotion } from '@/lib/mapMotion';
import { nextYear, type YearBar } from '@/lib/monitorYears';
import { useAmount } from './useAmount';

const fillOf = (on: boolean) => (on ? 'bg-terra-600' : 'bg-terra-300 group-enabled:group-hover:bg-terra-400');

function Bar({ share, on }: { share: number | null; on: boolean }) {
  return share === null ? null : (
    <span className={`block w-full rounded-t-sm ${fillOf(on)}`} style={{ height: `max(2px, ${(share * 100).toFixed(1)}%)` }} data-bar="" />
  );
}

function Ends({ bars }: { bars: readonly YearBar[] }) {
  return (
    <p aria-hidden="true" className="flex justify-between mt-0.5 text-xs leading-4 tabular-nums text-ink-muted">
      <span>{bars[0].year}</span>
      <span>{bars[bars.length - 1].year}</span>
    </p>
  );
}

/** The bars as a picture, with the years in `marked` filled. */
export function BarsPicture({ bars, marked, unit }: { bars: readonly YearBar[]; marked: readonly number[]; unit: string }) {
  const t = useTranslations('Map.years');
  const amount = useAmount(unit);
  const known = bars.filter((b): b is YearBar & { value: number } => b.value !== null);
  if (known.length === 0) return null;
  const [first, last] = [known[0], known[known.length - 1]];
  const words = (b: { value: number }) => `${amount.text(b.value)} ${amount.unit}`;
  return (
    <div role="img" aria-label={t('series_aria', { first: words(first), from: first.year, last: words(last), to: last.year })}>
      <div className="flex h-11 items-end gap-[3px]">
        {bars.map((b) => (
          <span key={b.year} className="flex h-full flex-1 items-end"><Bar share={b.share} on={marked.includes(b.year)} /></span>
        ))}
      </div>
      <Ends bars={bars} />
    </div>
  );
}

export interface YearBarsProps {
  bars: readonly YearBar[];
  year: number | null;
  unit: string;
  playing: boolean;
  onYear: (year: number) => void;
  onPlay: (playing: boolean) => void;
}

/** The panel's year: its row with the player, and the bars that set it. */
export default function YearBars({ bars, year, unit, playing, onYear, onPlay }: YearBarsProps) {
  const t = useTranslations('Map.years');
  const tc = useTranslations('monitor.controls');
  const amount = useAmount(unit);
  const known = bars.filter((b) => b.value !== null);
  // One stop for Tab: the chosen year, or the first with data when a link names a year before the bars.
  const stop = known.some((b) => b.year === year) ? year : (known[0]?.year ?? null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const to =
      event.key === 'ArrowRight' || event.key === 'ArrowUp' ? nextYear(bars, year)
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? nextYear(bars, year, -1)
          : event.key === 'Home' ? known[0].year
            : event.key === 'End' ? known[known.length - 1].year
              : undefined;
    if (to === undefined) return;
    event.preventDefault();
    if (to === null) return;
    onYear(to);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-year="${to}"]`)?.focus();
  };

  return (
    <div>
      <div className="flex min-h-7 items-center gap-1.5">
        <span aria-hidden="true" className="text-ink-muted">{tc('year')}</span>
        <output aria-live={playing ? 'off' : 'polite'} className="font-medium tabular-nums text-ink">{year ?? ''}</output>
        {/* Nothing moves by itself for a reader who asked for less motion: the bars do the same, one press at a time. */}
        {!prefersReducedMotion() && (
          <button
            type="button"
            onClick={() => onPlay(!playing)}
            className="ml-auto flex min-h-6 items-center gap-1 font-semibold text-terra-800 hover:underline focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11"
          >
            {playing ? <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" /> : <Play className="h-3 w-3" aria-hidden="true" />}
            {t(playing ? 'stop' : 'play')}
          </button>
        )}
      </div>
      <div role="radiogroup" aria-label={t('bars_aria')} onKeyDown={onKeyDown} className="flex h-11 items-end gap-[3px]">
        {bars.map((b) => {
          const label = b.value === null ? t('bar_none', { year: b.year }) : t('bar', { year: b.year, value: amount.text(b.value), unit: amount.unit });
          return (
            <button
              key={b.year}
              type="button"
              role="radio"
              aria-checked={b.year === year}
              aria-label={label}
              title={label}
              data-year={b.year}
              disabled={b.value === null}
              tabIndex={b.year === stop ? 0 : -1}
              onClick={() => onYear(b.year)}
              className="group flex h-full min-w-0 flex-1 items-end focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 disabled:cursor-not-allowed"
            >
              <Bar share={b.share} on={b.year === year} />
            </button>
          );
        })}
      </div>
      <Ends bars={bars} />
    </div>
  );
}
