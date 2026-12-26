'use client';

/**
 * What the docked panel's tabs are made of. A choice is a bordered button or
 * row: chosen, it is pale green with a green border and semibold text, and says
 * so to a screen reader (aria-pressed, or its own radio, tab or switch role).
 * Colour is only on the small icon tile, one hue a family, and never says
 * anything alone. Targets are 28 px or more on a mouse and 44 px on touch.
 *
 * InfoNote is the one small note of the panel: an (i) or a row opens it beside
 * the panel, over the map; Escape or a press outside closes it.
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Info, type LucideIcon } from 'lucide-react';

const FOCUS =
  'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terra-600';
/** 44 px on touch, whatever the row's own height. */
const TOUCH = '[@media(pointer:coarse)]:min-h-11';

/** How a bordered choice looks, chosen or not. */
export const choiceLook = (on: boolean, off = false) =>
  on
    ? 'relative z-[1] border-terra-600 bg-[#E3F1E9] font-semibold text-ink'
    : off
      ? 'border-line bg-paper text-ink-muted cursor-not-allowed'
      : 'border-gray-300 bg-paper text-ink hover:border-line-strong hover:bg-paper-sunken';

const HUES = {
  lime: 'bg-[#eaf1d8] text-[#4b6b12]',
  orange: 'bg-[#fbe7db] text-[#b4470e]',
  brown: 'bg-[#f6e7db] text-[#8a4b1e]',
  green: 'bg-[#cfe7db] text-terra-600',
  pale: 'bg-[#e3f1e9] text-terra-600',
  yellow: 'bg-[#f8efcf] text-[#7a5b00]',
  teal: 'bg-[#ddf0f1] text-[#0b6e78]',
  blue: 'bg-[#e2ecf6] text-[#2f5d8c]',
  purple: 'bg-[#eee6f6] text-[#6b4693]',
  grey: 'bg-[#ebeff1] text-ink-muted',
} as const;
export type Hue = keyof typeof HUES;
const TILES = { sm: ['h-[30px] w-[30px]', 'h-[18px] w-[18px]'], md: ['h-9 w-9', 'h-5 w-5'], lg: ['h-12 w-12', 'h-6 w-6'] } as const;

/** The small coloured square with a tool's or a family's icon. */
export function IconTile({ icon: Icon, hue, size = 'md' }: { icon: LucideIcon; hue: Hue; size?: keyof typeof TILES }) {
  const [box, mark] = TILES[size];
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-[9px] ${box} ${HUES[hue]}`}>
      <Icon className={mark} strokeWidth={1.7} />
    </span>
  );
}

/** A part of a tab: its title, a detail at the right, and what it holds. `step` numbers it. */
export function Section({ title, aside, step, tour, children }: {
  title: string;
  aside?: ReactNode;
  step?: number;
  tour?: string;
  children: ReactNode;
}) {
  return (
    <section data-tour={tour} className="mt-4 first:mt-0">
      <div className={`flex items-center gap-2 ${step ? 'mb-2' : 'mb-1.5'}`}>
        <h3 className={`flex shrink-0 items-center gap-2 font-semibold text-ink ${step ? 'text-sm' : ''}`}>
          {step && <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-terra-600 text-[13px] text-white">{step}</span>}
          {title}
        </h3>
        {aside && <span className="ml-auto min-w-0 truncate text-right text-ink-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  /** Why it cannot be chosen now; the choice stays in sight. */
  off?: string;
  title?: string;
}

/** The choices that are off, each with its reason, in words under the buttons. */
function Reasons({ id, options }: { id: string; options: readonly Choice<string>[] }) {
  const reasons = [...new Set(options.flatMap((o) => (o.off ? [o.off] : [])))];
  return reasons.map((reason, i) => (
    <p key={reason} className="mt-1.5 text-xs text-ink-muted">
      {options.filter((o) => o.off === reason).map((o) => o.label).join(', ')}: <span id={`${id}-off-${i}`}>{reason}</span>
    </p>
  ));
}
const reasonId = (id: string, options: readonly Choice<string>[], off?: string) =>
  off ? `${id}-off-${[...new Set(options.flatMap((o) => (o.off ? [o.off] : [])))].indexOf(off)}` : undefined;

const LOOKS = {
  /** Side by side, in equal columns. */
  grid: 'min-h-8 rounded-[7px] px-1.5',
  /** The icon over the name. */
  tall: 'min-h-[54px] flex-col gap-1 rounded-[10px] px-0.5 py-1.5',
  /** One bar cut in parts. */
  joined: '-ml-px min-h-8 flex-1 px-1.5 first:ml-0 first:rounded-l-[7px] last:rounded-r-[7px]',
  /** As wide as its name. */
  chips: 'min-h-7 rounded-full px-3',
} as const;

/** A few choices as bordered buttons. One that is off stays in sight, and its reason is written under them. */
export function ChoiceButtons<T extends string>({ label, value, options, onChange, look = 'grid', columns = 'grid-cols-2', tour }: {
  label: string;
  /** The chosen one, or all of them. */
  value: T | null | readonly T[];
  options: readonly (Choice<T> & { icon?: ReactNode })[];
  onChange: (value: T) => void;
  look?: keyof typeof LOOKS;
  columns?: string;
  tour?: string;
}) {
  const id = useId();
  const chosen = (o: T) => (Array.isArray(value) ? value.includes(o) : o === value);
  const row = look === 'joined' ? 'flex' : look === 'chips' ? 'flex flex-wrap gap-1.5' : `grid gap-1.5 ${columns}`;
  return (
    <div data-tour={tour}>
      <div role="group" aria-label={label} className={row}>
        {options.map((o) => {
          const on = chosen(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              aria-disabled={o.off ? true : undefined}
              aria-describedby={reasonId(id, options, o.off)}
              title={o.off ?? o.title}
              // What is chosen can always be let go of, even with no data.
              onClick={() => (!o.off || (on && Array.isArray(value))) && onChange(o.value)}
              className={`flex min-w-0 items-center justify-center gap-1.5 border text-center leading-tight ${LOOKS[look]} ${choiceLook(on, o.off !== undefined)} ${TOUCH} ${FOCUS}`}
            >
              {o.icon}
              <span className="min-w-0">{o.label}</span>
            </button>
          );
        })}
      </div>
      <Reasons id={id} options={options} />
    </div>
  );
}

/** What a large row shows: its tile, its name, a short sentence, and a detail at the right. */
export function RowFace({ id, icon, hue, label, about, note, aside }: {
  id: string; icon: LucideIcon; hue: Hue; label: string; about?: string; note?: string; aside?: ReactNode;
}) {
  return (
    <>
      <IconTile icon={icon} hue={hue} size={about ? 'md' : 'sm'} />
      <span className="min-w-0 flex-1 text-left">
        <span id={`${id}-name`} className="block font-semibold leading-[18px]">{label}</span>
        {about && <span id={`${id}-about`} className="block text-xs font-normal leading-4 text-ink-muted">{about}</span>}
        {note && <span id={`${id}-note`} className="block text-xs font-semibold leading-4">{note}</span>}
      </span>
      {aside && <span className="max-w-[7rem] shrink-0 truncate font-normal tabular-nums text-ink-muted">{aside}</span>}
    </>
  );
}
export const rowClass = (on: boolean, off = false) =>
  `flex w-full items-center gap-2.5 rounded-[10px] border py-1 pl-1.5 pr-2.5 ${TOUCH} ${FOCUS} ${choiceLook(on, off)} ${off ? '[&>span:first-child]:opacity-60' : ''}`;

/** A large row to press: a tool (pressed) or a group that opens (expanded). */
export function RowButton({ icon, hue, label, about, note, aside, pressed, expanded, controls, disabled = false, onClick }: {
  icon: LucideIcon;
  hue: Hue;
  label: string;
  about?: string;
  /** Why it is off, under the sentence. */
  note?: string;
  aside?: ReactNode;
  pressed?: boolean;
  expanded?: boolean;
  controls?: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const id = useId();
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-labelledby={`${id}-name`}
      aria-describedby={[about && `${id}-about`, note && `${id}-note`].filter(Boolean).join(' ') || undefined}
      disabled={disabled}
      onClick={onClick}
      className={rowClass(Boolean(pressed ?? expanded), disabled)}
    >
      <RowFace id={id} icon={icon} hue={hue} label={label} about={about} note={note} aside={aside} />
    </button>
  );
}

/** One of a list, as radios: a column, or bordered buttons in two. One without data stays in sight, off, with the reason. */
export function RadioRows<T extends string>({ label, value, options, onChange, buttons = false }: {
  label: string;
  value: T | null;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  buttons?: boolean;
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
    <div role="radiogroup" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown} className={buttons ? 'grid grid-cols-2 gap-1.5' : ''}>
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
            className={
              buttons
                ? `flex min-h-8 min-w-0 flex-col items-center justify-center rounded-[7px] border px-1.5 py-1 text-center ${TOUCH} ${FOCUS} ${choiceLook(on, off)}`
                : `flex min-h-6 w-full items-center gap-2 text-left ${TOUCH} ${FOCUS} ${off ? 'cursor-not-allowed text-ink-muted' : 'text-ink'}`
            }
          >
            {!buttons && <span
              aria-hidden="true"
              className={`h-3.5 w-3.5 shrink-0 rounded-full bg-paper ${on ? 'border-[4.5px] border-terra-800' : 'border-[1.5px] border-line-strong'}`}
            />}
            <span id={`${id}-${o.value}`} className={`min-w-0 max-w-full leading-tight ${buttons ? '' : 'flex-1'}`}>{o.label}</span>
            {off && <span id={`${id}-${o.value}-off`} className="shrink-0 text-[11px] leading-[13px] text-ink-muted">{o.off}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** One thing to turn on or off: its symbol, its name, a count or the reason it is off, and the switch. */
export function SwitchRow({ label, on, onToggle, symbol, count, off, title, children }: {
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
    <div className="flex min-h-8 items-center gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={`${id}-name`}
        aria-describedby={aside ? `${id}-aside` : undefined}
        disabled={off !== undefined}
        title={title}
        onClick={onToggle}
        className={`flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded text-left ${TOUCH} ${FOCUS} disabled:cursor-not-allowed`}
      >
        {symbol}
        <span id={`${id}-name`} className={`min-w-0 flex-1 leading-tight ${off ? 'text-ink-muted' : 'text-ink'}`}>{label}</span>
        {aside && <span id={`${id}-aside`} className="shrink-0 text-xs tabular-nums text-ink-muted">{aside}</span>}
        <span aria-hidden="true" className={`flex h-[18px] w-8 shrink-0 rounded-full p-0.5 ${on ? 'justify-end bg-terra-600' : 'bg-line-strong'} ${off ? 'opacity-40' : ''}`}>
          <span className="h-3.5 w-3.5 rounded-full bg-white" />
        </span>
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
export function InfoNote({ title, label, children, trigger, className, describedBy }: {
  title: string;
  /** The button's name ("Sobre: Frigoríficos"). */
  label: string;
  children: ReactNode;
  trigger?: ReactNode;
  className?: string;
  describedBy?: string;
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
        aria-describedby={describedBy}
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
