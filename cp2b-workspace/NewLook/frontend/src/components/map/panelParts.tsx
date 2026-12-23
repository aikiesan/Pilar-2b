'use client';

/**
 * What the docked panel's tabs are made of: thin rows with a label column and
 * a value, no boxes. A choice of two or three is plain text with the chosen one
 * underlined; a longer list is its value with a small chevron; a list of
 * biomasses is a column of radios. Rows are 23 to 30 px on a mouse, at least
 * 24 px apart (WCAG 2.2, 2.5.8), and 44 px on a touch screen.
 *
 * InfoNote is the one small note of the panel: an (i) or a row opens it beside
 * the panel, over the map; Escape or a press outside closes it.
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Info } from 'lucide-react';

const FOCUS =
  'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terra-600';
/** 44 px on touch, whatever the row's own height. */
const TOUCH = '[@media(pointer:coarse)]:min-h-11';
export const HAIRLINE = 'my-2 h-px border-0 bg-line';

/** A row of the panel: its name in the label column, its control beside it. */
export function PanelRow({ label, htmlFor, children, tour }: { label: string; htmlFor?: string; children: ReactNode; tour?: string }) {
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div data-tour={tour} className="flex min-h-7 items-center">
      <Label htmlFor={htmlFor} aria-hidden={htmlFor ? undefined : true} className="w-[66px] shrink-0 text-ink-muted">{label}</Label>
      {children}
    </div>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  /** Why it cannot be chosen now; the choice stays in sight. */
  off?: string;
  title?: string;
}

/** Two or three choices as plain text, the chosen one underlined. */
export function TextChoice<T extends string>({ label, value, options, onChange, tour }: {
  label: string;
  value: T | null;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  tour?: string;
}) {
  return (
    <PanelRow label={label} tour={tour}>
      <div role="group" aria-label={label} className="flex flex-wrap items-center gap-x-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              disabled={o.off !== undefined}
              title={o.off ?? o.title}
              onClick={() => onChange(o.value)}
              className={`h-6 min-w-6 ${TOUCH} ${FOCUS} disabled:cursor-not-allowed ${
                on
                  ? 'font-semibold text-terra-800 shadow-[0_2px_0_rgb(var(--terra))]'
                  : 'text-ink-muted enabled:hover:text-ink disabled:text-ink-muted/70'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </PanelRow>
  );
}

/** A longer list: its value and a small chevron, over the browser's own list. */
export function ValueSelect<T extends string>({ label, value, options, onChange, tour, disabled = false }: {
  label: string;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  tour?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <PanelRow label={label} htmlFor={id} tour={tour}>
      <span className="relative flex min-w-0 flex-1 items-center">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as T)}
          className={`h-6 w-full cursor-pointer appearance-none truncate rounded-sm border-0 bg-transparent bg-none py-0 pl-0 pr-5 text-xs font-medium text-ink ${TOUCH} ${FOCUS}`}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.off !== undefined}>
              {o.off ? `${o.label} (${o.off})` : o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-0 h-3 w-3 text-ink-muted" aria-hidden="true" />
      </span>
    </PanelRow>
  );
}

/** A column of radios. One without data stays in sight, off, with the reason at its right. */
export function RadioRows<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T | null;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  const rows = useRef<Map<T, HTMLButtonElement>>(new Map());
  const usable = options.filter((o) => o.off === undefined);
  const stop = usable.some((o) => o.value === value) ? value : usable[0]?.value;
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0 || usable.length === 0) return;
    e.preventDefault();
    const at = usable.findIndex((o) => o.value === stop);
    const next = usable[(at + step + usable.length) % usable.length];
    onChange(next.value);
    rows.current.get(next.value)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown} className="pb-1 pl-[26px]">
      {options.map((o) => {
        const on = o.value === value;
        const off = o.off !== undefined;
        return (
          <button
            key={o.value}
            ref={(el) => {
              if (el) rows.current.set(o.value, el);
              else rows.current.delete(o.value);
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-disabled={off || undefined}
            aria-labelledby={`${id}-${o.value}`}
            aria-describedby={off ? `${id}-${o.value}-off` : undefined}
            tabIndex={!off && o.value === stop ? 0 : -1}
            onClick={() => !off && onChange(o.value)}
            className={`flex min-h-6 w-full items-center gap-2 text-left ${TOUCH} ${FOCUS} ${off ? 'cursor-not-allowed text-ink-muted' : 'text-ink'}`}
          >
            <span
              aria-hidden="true"
              className={`h-3.5 w-3.5 shrink-0 rounded-full bg-paper ${on ? 'border-[4.5px] border-terra-800' : 'border-[1.5px] border-line-strong'}`}
            />
            <span id={`${id}-${o.value}`} className="min-w-0 flex-1 leading-tight">{o.label}</span>
            {off && <span id={`${id}-${o.value}-off`} className="shrink-0 text-[11px] text-ink-muted">{o.off}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** One thing to turn on or off: a 14 px box, its symbol, its name and, at the right, a count or the reason it is off. */
export function CheckRow({ label, on, onToggle, symbol, count, off, title, children }: {
  label: string;
  on: boolean;
  onToggle: () => void;
  symbol?: ReactNode;
  count?: string;
  /** Why it cannot be turned on here. */
  off?: string;
  title?: string;
  /** After the row's button: its (i). */
  children?: ReactNode;
}) {
  const id = useId();
  const aside = off ?? count;
  return (
    <div className="flex min-h-6 items-center">
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        aria-labelledby={`${id}-name`}
        aria-describedby={aside ? `${id}-aside` : undefined}
        disabled={off !== undefined}
        title={title}
        onClick={onToggle}
        className={`flex min-h-6 min-w-0 flex-1 items-center gap-2 text-left ${TOUCH} ${FOCUS} disabled:cursor-not-allowed`}
      >
        <span
          aria-hidden="true"
          className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${on ? 'border-terra-800 bg-terra-800 text-white' : 'border-line-strong bg-paper'} ${off ? 'opacity-50' : ''}`}
        >
          {on && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
        </span>
        {symbol}
        <span id={`${id}-name`} className={`min-w-0 flex-1 leading-tight ${off ? 'text-ink-muted' : 'text-ink'}`}>{label}</span>
        {aside && <span id={`${id}-aside`} className="shrink-0 text-[11px] tabular-nums text-ink-muted">{aside}</span>}
      </button>
      {children}
    </div>
  );
}

/** The gap between the panel's edge and the note, and the note's width. */
const NOTE_GAP = 8;
const NOTE_WIDTH = 236;

/**
 * A small note beside the panel. Its button is an (i), or `trigger` (a whole
 * row). The note is drawn at the end of the page, so the panel's own scroll
 * never cuts it; it takes the focus and gives it back.
 */
export function InfoNote({ title, label, children, trigger, className }: {
  title: string;
  /** The button's name ("Sobre: Frigoríficos"). */
  label: string;
  children: ReactNode;
  trigger?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const open = at !== null;

  const close = useCallback((giveBack: boolean) => {
    setAt(null);
    if (giveBack) button.current?.focus();
  }, []);

  const toggle = () => {
    if (open || !button.current) return close(true);
    const row = button.current.getBoundingClientRect();
    const dock = button.current.closest('[data-map-dock]')?.getBoundingClientRect();
    const right = dock?.right ?? row.right;
    setAt({ left: Math.min(right + NOTE_GAP, Math.max(NOTE_GAP, window.innerWidth - NOTE_WIDTH - NOTE_GAP)), top: Math.max(NOTE_GAP, row.top - 8) });
  };

  useEffect(() => {
    if (!open) return;
    const el = note.current;
    el?.focus();
    // A note lower than the window goes up until it fits.
    if (el) {
      const over = el.getBoundingClientRect().bottom + NOTE_GAP - window.innerHeight;
      if (over > 0) setAt((p) => p && { ...p, top: Math.max(NOTE_GAP, p.top - over) });
    }
    const inside = (target: EventTarget | null) =>
      target instanceof Node && (note.current?.contains(target) || button.current?.contains(target));
    const onPointer = (e: Event) => {
      if (!inside(e.target)) close(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); // the map's Escape (clear the pick) skips it
      close(true);
    };
    const onResize = () => close(false);
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('focusin', onPointer);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('focusin', onPointer);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, close]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={toggle}
        className={className ?? `grid h-6 w-6 shrink-0 place-items-center rounded text-ink-muted hover:text-ink [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 ${FOCUS}`}
      >
        {trigger ?? <Info className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden="true" />}
      </button>
      {at && createPortal(
        <div
          ref={note}
          role="dialog"
          aria-labelledby={id}
          tabIndex={-1}
          style={{ left: at.left, top: at.top, width: NOTE_WIDTH }}
          className="surface-light fixed z-[1200] max-h-[calc(100vh-16px)] overflow-y-auto rounded-lg bg-paper px-3 py-2.5 text-xs leading-4 text-ink shadow-[0_1px_2px_rgb(30_62_76/0.12),0_4px_14px_rgb(30_62_76/0.1)] focus:outline-none"
        >
          <p id={id} className="font-semibold">{title}</p>
          <div className="mt-0.5 space-y-1">{children}</div>
        </div>,
        document.body,
      )}
    </>
  );
}
