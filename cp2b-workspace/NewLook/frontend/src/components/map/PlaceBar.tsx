'use client';

/**
 * The one control for the map's place, in the site header (md and up): the
 * path on the left, the search on the right.
 *
 * The path opens three columns, region, state and municipality. A choice goes
 * to the map at once and the menu stays, so the reader can keep going down; it
 * closes on a municipality, "Ver no mapa", Escape or a step outside. Typing
 * puts what was found in the columns' place, best first, and Enter takes the
 * first one.
 *
 * Keyboard: each column is a listbox with one Tab stop (up and down move in
 * it, left and right between columns); the search is an ARIA 1.2 combobox.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { SCOPE_BRAZIL } from '@/data/brazilStates';
import { usePlacePicker, type PlaceOption, type PlacePickerProps } from './usePlacePicker';

const GRID_COLUMNS = 5;
const RING = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600';
const TITLE = 'px-2.5 pb-1 text-[0.8125rem] font-semibold text-ink-muted';

export function BiogasDot() {
  return <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-terra-700" />;
}

function Option({ option, stop, short = false, letters = false }: { option: PlaceOption; stop: boolean; short?: boolean; letters?: boolean }) {
  return (
    <div
      role="option"
      aria-selected={option.selected}
      aria-label={option.label}
      title={letters ? option.label : undefined}
      tabIndex={stop ? 0 : -1}
      onClick={option.pick}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        option.pick();
      }}
      className={`flex cursor-pointer items-center gap-2 rounded-md ${letters ? 'justify-center gap-1 px-0' : 'px-2.5'} ${short ? 'min-h-7' : 'min-h-[30px]'} [@media(pointer:coarse)]:min-h-11 ${RING} ${
        option.selected ? 'bg-terra-100 font-semibold' : 'hover:bg-paper-sunken'
      }`}
    >
      <span className={letters ? '' : 'min-w-0 flex-1 truncate'}>{option.name}</span>
      {option.dot && <BiogasDot />}
      {option.note && !letters && <span className="font-normal tabular-nums text-ink-muted">{option.note}</span>}
    </div>
  );
}

/** One step. `first` is the whole of the step above, apart from its parts by a hairline. */
function Column({ id, title, first, options, letters = false, short = false, children }: {
  id: string; title: string; first?: PlaceOption | null; options: PlaceOption[]; letters?: boolean; short?: boolean; children?: ReactNode;
}) {
  const all = first ? [first, ...options] : options;
  // One Tab stop: what is chosen, or the first.
  const stop = Math.max(all.findIndex((o) => o.selected), 0);
  return (
    <div className="flex min-h-0 flex-col px-2 pt-2.5">
      <p id={id} className={TITLE}>{title}</p>
      {all.length > 0 && (
        <div
          role="listbox"
          aria-labelledby={id}
          data-letters={letters || undefined}
          className={`min-h-0 pb-2 ${letters ? 'grid grid-cols-5 gap-x-0.5' : short ? 'overflow-y-auto' : ''}`}
        >
          {all.map((option, i) => (
            <div key={option.key} role="presentation" className={first && i === 0 && short ? 'mb-1 border-b border-line pb-1' : undefined}>
              <Option option={option} stop={i === stop} short={short && i > 0} letters={letters} />
            </div>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

export default function PlaceBar(props: PlacePickerProps) {
  const { scope, monitor, onClear } = props;
  const t = useTranslations('Map.place');
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const picker = usePlacePicker(props, touched);
  const { query, setQuery, searching, results, active } = picker;
  const shown = open || searching;

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!shown) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) closeRef.current();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [shown]);

  // As wide as its columns ask for, wherever the bar starts: moved left as far as the window's edge requires.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const bar = rootRef.current;
    if (!shown || !menu || !bar) return;
    const fit = () => {
      menu.style.left = `${Math.min(0, document.documentElement.clientWidth - 12 - menu.offsetWidth - bar.getBoundingClientRect().left)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [shown]);

  const chosen = () => menuRef.current?.querySelectorAll<HTMLElement>('[role="listbox"] [aria-selected="true"]');
  // Opened: the focus goes to what is chosen, a state before its region. The municipality is brought into sight.
  useEffect(() => {
    if (!open) return;
    const marks = [...(chosen() ?? [])];
    const columns = marks.filter((el) => !el.closest(`[aria-labelledby="${CSS.escape(`${id}-m`)}"]`));
    (picker.state ? columns[1] ?? columns[0] : columns[0])?.focus();
    marks[marks.length - 1]?.scrollIntoView?.({ block: 'nearest' });
    // Only when it opens: a choice made inside keeps its own focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // The states change from letters to names under the focus: it goes to the one chosen.
  useEffect(() => {
    if (!open || document.activeElement !== document.body) return;
    const marks = chosen();
    (marks?.[1] ?? marks?.[0])?.focus();
  }, [open, scope]);

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[role="option"]');
    const list = at?.closest<HTMLElement>('[role="listbox"]');
    if (!at || !list || searching) return;
    const items = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
    const i = items.indexOf(at);
    const letters = list.dataset.letters !== undefined;
    const beside = (step: 1 | -1) => {
      const lists = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="listbox"]') ?? [])];
      const to = lists[lists.indexOf(list) + step];
      return to?.querySelector<HTMLElement>('[role="option"][tabindex="0"]') ?? undefined;
    };
    const down = letters ? GRID_COLUMNS : 1;
    let to: HTMLElement | undefined;
    if (e.key === 'ArrowDown') to = items[i + down];
    else if (e.key === 'ArrowUp') to = items[i - down];
    else if (e.key === 'ArrowRight') to = letters && i + 1 < items.length ? items[i + 1] : beside(1);
    else if (e.key === 'ArrowLeft') to = letters && i % GRID_COLUMNS > 0 ? items[i - 1] : beside(-1);
    else if (e.key === 'Home') to = items[0];
    else if (e.key === 'End') to = items[items.length - 1];
    else return;
    e.preventDefault();
    to?.focus();
  };

  const take = (option: PlaceOption | undefined) => {
    if (!option) return;
    close();
    option.pick();
  };
  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const move = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (move !== 0 && results.length > 0) {
      e.preventDefault();
      picker.setActive((active + move + results.length) % results.length);
    } else if (e.key === 'Enter' && searching) {
      e.preventDefault();
      take(results[active]);
    }
  };
  const onEscape = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); // the map's Escape (clear the selection) skips it
    if (searching) setQuery('');
    else if (open) {
      setOpen(false);
      pathRef.current?.focus();
    } else if (e.target === inputRef.current) onClear();
  };

  const resultId = (i: number) => `${id}-r${i}`;
  const resultRow = (option: PlaceOption, i: number) => (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- keyboard: the combobox input (arrows, Enter)
    <div
      key={option.key}
      id={resultId(i)}
      role="option"
      aria-selected={i === active}
      aria-label={option.label}
      onMouseDown={(e) => e.preventDefault()}
      onMouseEnter={() => picker.setActive(i)}
      onClick={() => take(option)}
      className={`flex min-h-[30px] cursor-pointer items-center gap-2 rounded-md px-2.5 [@media(pointer:coarse)]:min-h-11 ${i === active ? 'bg-paper-sunken' : ''}`}
    >
      <span className="min-w-0 flex-1 truncate">{option.name}</span>
      {option.dot && <BiogasDot />}
      <span className="shrink-0 text-ink-muted">{option.note}</span>
    </div>
  );

  return (
    <div
      ref={rootRef}
      onKeyDown={onEscape}
      onFocus={() => setTouched(true)}
      onBlur={(e) => {
        if (shown && e.relatedTarget && !rootRef.current?.contains(e.relatedTarget as Node)) close();
      }}
      className="relative h-full w-full min-w-0"
    >
      <div className={`surface-light flex h-full items-stretch rounded-lg border [container-type:inline-size] bg-paper text-[0.8125rem] text-ink ${shown ? 'border-terra-700' : 'border-line-strong'}`}>
        <button
          ref={pathRef}
          type="button"
          data-tour="map-scope"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={t('open', { place: picker.place })}
          title={picker.place}
          onClick={() => {
            setTouched(true);
            setQuery('');
            setOpen((o) => !o);
          }}
          className={`flex min-w-0 max-w-[62%] shrink-0 items-center gap-1 rounded-l-lg border-r border-line-strong px-3 hover:bg-paper-sunken ${RING}`}
        >
          {/* A narrow bar keeps the end of the path: the place, and a municipality's state. */}
          {picker.path.map((part, i) => {
            const end = i === picker.path.length - 1;
            const kept = !end && i > 0 && i === picker.path.length - 2 && props.picked !== null;
            return (
              <span key={`${i}-${part}`} className={`items-center gap-1 whitespace-nowrap ${end ? 'flex min-w-0 font-semibold' : `shrink-0 text-ink-muted ${kept ? 'flex' : 'hidden [@container(min-width:480px)]:flex'}`}`}>
                {i > 0 && <ChevronRight className={`h-3 w-3 shrink-0 text-ink-muted ${end && props.picked !== null ? '' : 'hidden [@container(min-width:480px)]:block'}`} aria-hidden="true" />}
                <span className={end ? 'truncate' : ''}>{part}</span>
              </span>
            );
          })}
          <ChevronDown className={`ml-1.5 h-3 w-3 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <div data-tour="map-search" className="flex min-w-0 flex-1 items-center rounded-r-lg focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-terra-600">
          <Search className="ml-3 h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={t('label')}
            aria-autocomplete="list"
            aria-expanded={searching && results.length > 0}
            aria-controls={searching && results.length > 0 ? `${id}-results` : undefined}
            aria-activedescendant={searching && results.length > 0 ? resultId(active) : undefined}
            aria-describedby={`${id}-status`}
            autoComplete="off"
            value={query}
            placeholder={t('placeholder')}
            onChange={(e) => {
              setTouched(true);
              setQuery(e.target.value);
            }}
            onKeyDown={onInputKey}
            data-testid="map-municipality-search"
            className="h-full w-full min-w-0 border-0 bg-transparent text-ellipsis px-2.5 py-0 text-[0.8125rem] text-ink placeholder:text-ink-muted focus:outline-none focus:ring-0"
          />
          {query && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setQuery('')}
              aria-label={t('clear')}
              className={`mr-1 grid h-6 w-6 shrink-0 place-items-center rounded text-ink-muted hover:text-ink [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 ${RING}`}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {shown && (
        <div
          ref={menuRef}
          role={searching ? undefined : 'dialog'}
          aria-label={searching ? undefined : t('menu')}
          onKeyDown={onMenuKey}
          className="surface-light map-pop absolute left-0 top-full z-[1200] mt-1.5 flex max-h-[calc(100vh-5rem)] w-[656px] min-w-full max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-[10px] border border-line bg-paper text-[0.8125rem] text-ink shadow-lg"
        >
          {searching ? (
            results.length > 0 && (
              <div id={`${id}-results`} role="listbox" aria-label={t('results')} className={`grid h-[344px] min-h-0 divide-x divide-line overflow-y-auto py-2.5 ${picker.foundPlaces.length > 0 && picker.foundCities.length > 0 ? 'grid-cols-[43fr_57fr]' : 'grid-cols-1'}`}>
                {/* One kind found: it takes the whole width, with no title over nothing. */}
                {picker.foundPlaces.length > 0 && <div role="group" aria-labelledby={`${id}-gp`} className="px-2">
                  <p id={`${id}-gp`} role="presentation" className={TITLE}>{t('places')}</p>
                  {picker.foundPlaces.map((option, i) => resultRow(option, i))}
                </div>}
                {picker.foundCities.length > 0 && <div role="group" aria-labelledby={`${id}-gm`} className="px-2">
                  <p id={`${id}-gm`} role="presentation" className={TITLE}>{picker.citiesTitle}</p>
                  {picker.foundCities.map((option, i) => resultRow(option, picker.foundPlaces.length + i))}
                </div>}
              </div>
            )
          ) : (
            <div className={`grid h-[344px] min-h-0 divide-x divide-line [grid-template-rows:minmax(0,1fr)] ${monitor ? 'grid-cols-[28fr_36fr_36fr]' : 'grid-cols-2'}`}>
              {monitor && <Column id={`${id}-re`} title={t('region')} options={picker.regions} />}
              {monitor && scope === SCOPE_BRAZIL
                ? <Column id={`${id}-s`} title={t('state')} options={picker.letters} letters />
                : <Column id={`${id}-s`} title={t('state')} first={picker.wholeRegion} options={picker.states} />}
              <Column id={`${id}-m`} title={t('municipality')} first={picker.wholeState} short
                options={picker.municipalities.map((o) => ({ ...o, pick: () => take(o) }))}
              >
                {!picker.state && <p className="px-2.5 text-ink-muted">{t('pick_state')}</p>}
                {picker.state && picker.names.loading && <p className="px-2.5 text-ink-muted">{t('loading')}</p>}
                {picker.state && picker.names.failed && <p className="px-2.5 text-ink-muted">{t('failed')}</p>}
              </Column>
            </div>
          )}
          {searching && picker.status && <p aria-hidden="true" className="px-[18px] py-3 text-ink-muted">{picker.status}</p>}
          <div className="flex items-center gap-2 border-t border-line py-1.5 pl-[18px] pr-2 text-ink-muted">
            <BiogasDot />
            <p className="min-w-0 flex-1">{t('key')}</p>
            <button type="button" onClick={close} className={`min-h-7 rounded-md px-2.5 font-semibold text-terra-800 hover:bg-paper-sunken [@media(pointer:coarse)]:min-h-11 ${RING}`}>
              {t('see')}
            </button>
          </div>
        </div>
      )}
      <p id={`${id}-status`} role="status" className="sr-only">
        {searching ? picker.status || t('found', { count: results.length }) : ''}
      </p>
    </div>
  );
}
