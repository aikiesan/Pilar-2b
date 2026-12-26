'use client';

/**
 * The floating result card: what the reader needs at a glance about the place
 * they picked. From md up: name and state, one figure, its rank and one link to
 * the full profile, which opens in the same place (MapInfoWindow). On phones it
 * is a sheet, with room for a second figure and a small series.
 *
 * It only shows what it is given: a missing value is `null` and reads "sem
 * dado", or the source's own words for it; nothing is estimated.
 */
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRight, X } from 'lucide-react';
import { PROFILE_TITLE_ID } from './MapInfoWindow';
import { MAP_CARD_CLASS } from './mapWindowShell';

export interface ResultFigure {
  label: string;
  /** null: no value. undefined: still loading. */
  value: string | null | undefined;
  unit?: string;
  /** The words for "no value", when the source has its own. */
  noValue?: string;
}

export interface MapResultCardProps {
  title: string;
  context?: string;
  /** The rank in a few words, for the card over the map; the full sentence stays for screen readers and on hover. */
  rank?: string;
  figures: readonly ResultFigure[];
  /** Two figures to read side by side, in place of the card's one and before the sheet's. */
  pair?: readonly [ResultFigure, ResultFigure];
  /** One line under the pair: how the two compare, or why they cannot be. */
  pairNote?: string;
  chart?: ReactNode;
  /** The card over the map: the place's years, under the figure. */
  years?: ReactNode;
  /** Brasil by state: the state as a place of its own. */
  onSeeState?: () => void;
  onOpenProfile: () => void;
  onClose: () => void;
  /** Phones: a sheet on the bottom bar instead of a card over the map. */
  sheet?: boolean;
}

export default function MapResultCard({ title, context, rank, figures, pair, pairNote, chart, years, onSeeState, onOpenProfile, onClose, sheet = false }: MapResultCardProps) {
  const t = useTranslations('Map.card');
  const shown = pair ? [...pair, ...(sheet ? figures : [])] : figures.slice(0, sheet ? 2 : 1);
  const contextLine = context && <p className={sheet ? 'text-[0.8125rem] leading-snug text-ink-muted' : 'text-ink-muted'}>{context}</p>;
  return (
    <section
      aria-labelledby={PROFILE_TITLE_ID}
      data-testid="map-result-card"
      className={
        sheet
          ? 'surface-light absolute inset-x-0 bottom-[var(--map-bottom-bar,0px)] z-[1101] max-h-[55%] overflow-y-auto border-t border-line bg-paper p-4 text-ink map-window'
          : `${MAP_CARD_CLASS} px-3.5 py-2.5 text-xs`
      }
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={PROFILE_TITLE_ID} tabIndex={-1} className={sheet ? 'text-lg font-bold leading-snug text-ink outline-none' : 'text-sm font-semibold leading-[18px] text-ink outline-none'}>
            {title}
          </h2>
          {sheet && contextLine}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('close')}
          title={t('close')}
          className="-mr-1.5 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-paper-sunken hover:text-ink focus-ring md:-mr-2 md:-mt-1 md:h-6 md:w-6 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
        >
          <X className={sheet ? 'h-5 w-5' : 'h-4 w-4'} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <dl className={sheet ? 'mt-3 grid grid-cols-2 gap-x-4 gap-y-2' : pair ? 'grid grid-cols-2 gap-x-3' : ''}>
        {shown.map(({ label, value, unit, noValue }) => (
          <div key={label} className="min-w-0">
            <dt className={sheet ? 'text-[0.8125rem] leading-snug text-ink-muted' : 'text-ink-muted'}>{label}</dt>
            <dd className="mt-0.5">
              {value === undefined ? (
                <span role="status" className="text-sm text-ink-muted">{t('loading')}</span>
              ) : value === null ? (
                <span className="text-sm text-ink">{noValue ?? t('no_data')}</span>
              ) : (
                <>
                  <span className={sheet ? 'text-2xl font-bold leading-tight tabular-nums text-ink' : 'text-[17px] font-semibold leading-[22px] tabular-nums text-ink'}>{value}</span>{' '}
                  {unit && <span className={sheet ? 'text-[0.8125rem] text-ink' : 'text-ink'}>{unit}</span>}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {pairNote && <p className={sheet ? 'mt-2 text-[0.8125rem] leading-snug text-ink' : 'mt-1 text-ink'}>{pairNote}</p>}
      {sheet && chart && <div className="mt-3">{chart}</div>}
      {!sheet && years}
      <div className={sheet ? '' : 'flex items-center justify-between gap-2'}>
      {!sheet && (rank && context ? (
        <p title={context} className="min-w-0 text-ink-muted">
          <span aria-hidden="true">{rank}</span>
          <span className="sr-only">{context}</span>
        </p>
      ) : contextLine)}
      <button
        type="button"
        onClick={onOpenProfile}
        className={`flex shrink-0 items-center gap-1.5 font-semibold text-terra-700 underline-offset-2 hover:underline focus-ring ${sheet ? 'mt-2 min-h-11 text-sm' : 'min-h-7 [@media(pointer:coarse)]:min-h-11'}`}
      >
        {t('full_profile')}
        {sheet && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
      </button>
      </div>
      {onSeeState && (
        <button
          type="button"
          onClick={onSeeState}
          className={`w-full rounded-md border border-line-strong font-semibold text-terra-800 hover:bg-paper-sunken focus-ring ${sheet ? 'mt-2 min-h-11 text-sm' : 'mt-1.5 min-h-7 [@media(pointer:coarse)]:min-h-11'}`}
        >
          {t('see_state')}
        </button>
      )}
    </section>
  );
}
