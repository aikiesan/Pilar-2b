/** What the floating cards of Municípios and Projeto are made of. */
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { PROFILE_TITLE_ID } from './MapInfoWindow';
import { MAP_CARD_CLASS } from './mapWindowShell';

const FOCUS = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terra-600';
const TOUCH = '[@media(pointer:coarse)]:min-h-11';
const BUTTON = `inline-flex min-h-7 items-center rounded-md px-2.5 font-semibold ${TOUCH} ${FOCUS}`;
export const CARD_PRIMARY = `${BUTTON} bg-terra-800 text-white hover:bg-terra-900`;
export const CARD_SECONDARY = `${BUTTON} border border-line-strong text-ink hover:bg-paper-sunken`;
export const CARD_LINK = `inline-flex min-h-6 items-center font-semibold text-terra-700 underline-offset-2 hover:underline ${TOUCH} ${FOCUS}`;

/** The card: its title, the button that closes it, and what it says. */
export function MapCard({ title, closeLabel, onClose, children, testId }: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  testId: string;
}) {
  return (
    <section
      aria-labelledby={PROFILE_TITLE_ID}
      data-testid={testId}
      className={`${MAP_CARD_CLASS} map-scroll max-h-[calc(100%-var(--map-slot-top,4rem)-var(--map-slot-foot,1rem))] overflow-y-auto px-3.5 py-2.5 text-xs`}
    >
      <div className="flex items-start justify-between gap-2">
        <h2 id={PROFILE_TITLE_ID} tabIndex={-1} className="min-w-0 text-sm font-semibold leading-[18px] text-ink outline-none">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          title={closeLabel}
          className={`-mr-2 -mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-paper-sunken hover:text-ink [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 ${FOCUS}`}
        >
          <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      {children}
    </section>
  );
}

/** A name at the left, its value at the right. */
export function CardRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[19px] items-baseline justify-between gap-3">
      <dt className="min-w-0 leading-tight text-ink-muted">{label}</dt>
      <dd className="shrink-0 tabular-nums">{children}</dd>
    </div>
  );
}
