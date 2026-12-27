'use client';

/**
 * The map's place on phones: one button over the map that names it, and a
 * full-height sheet with the search on top and region, state and municipality
 * as steps. A choice goes to the map at once and brings the next step; a
 * municipality, a search result or the button at the foot shows the map.
 *
 * The sheet is drawn at the page's end, over the site header: the map's own
 * area keeps everything inside it under the header.
 */
import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { ChevronDown, Search, X } from 'lucide-react';
import { getState, isRegion, regionOf, SCOPE_BRAZIL, type MapScope } from '@/data/brazilStates';
import { useDialog } from '@/hooks/useDialog';
import { BiogasDot } from './PlaceBar';
import { usePlacePicker, type PlaceOption, type PlacePickerProps } from './usePlacePicker';

type Step = 'region' | 'state' | 'municipality';
const STEPS: readonly Step[] = ['region', 'state', 'municipality'];
const RING = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600';

/** Which article the place's name takes in Portuguese: "Ver a Bahia no mapa", "Ver o Paraná no mapa". */
const FEMININE = new Set(['BA', 'PB']);
const MASCULINE = new Set(['AC', 'AP', 'AM', 'CE', 'DF', 'ES', 'MA', 'PA', 'PR', 'PI', 'RJ', 'RN', 'RS', 'TO']);
const seeKey = (scope: MapScope) => {
  if (scope === SCOPE_BRAZIL) return 'see_place_o';
  if (isRegion(scope)) return 'see_region';
  const sigla = getState(scope)?.sigla ?? '';
  return FEMININE.has(sigla) ? 'see_place_a' : MASCULINE.has(sigla) ? 'see_place_o' : 'see_place';
};
const stepOf = (scope: MapScope): Step => (getState(scope) ? 'municipality' : regionOf(scope) ? 'state' : 'region');

/** A sheet row is 48 px: a thumb's target. */
function Row({ option, id, active, tabIndex, onTake }: { option: PlaceOption; id?: string; active: boolean; tabIndex?: number; onTake: () => void }) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-label={option.label}
      tabIndex={tabIndex}
      onClick={onTake}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTake();
        }
      }}
      className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-md px-3 ${RING} ${active ? 'bg-terra-100 font-semibold' : ''}`}
    >
      <span className="min-w-0 flex-1 truncate">{option.name}</span>
      {option.dot && <BiogasDot />}
      {option.note && <span className="shrink-0 font-normal tabular-nums text-ink-muted">{option.note}</span>}
    </div>
  );
}

function Sheet({ onClose, ...props }: PlacePickerProps & { onClose: () => void }) {
  const { scope, monitor } = props;
  const t = useTranslations('Map.place');
  const id = useId();
  const dialogRef = useDialog<HTMLDivElement>(true, onClose);
  const picker = usePlacePicker(props, true, 30);
  const { searching, results, active } = picker;
  const steps = monitor ? STEPS : STEPS.slice(1);
  const [step, setStep] = useState<Step>(() => (monitor ? stepOf(scope) : 'state'));
  // A choice brings the next step, whether it came from this list or from the one before.
  const [seen, setSeen] = useState(scope);
  if (seen !== scope) {
    setSeen(scope);
    setStep(stepOf(scope));
  }
  // The row chosen went with its list, and the focus with it: the new step's tab takes it.
  useEffect(() => {
    if (document.activeElement === document.body) document.getElementById(`${id}-${stepOf(scope)}`)?.focus();
  }, [scope, id]);

  const take = (option: PlaceOption | undefined) => {
    if (!option) return;
    onClose();
    option.pick();
  };
  const whole = picker.wholeRegion && picker.region
    ? { ...picker.wholeRegion, name: t('whole_region_of', { region: t(`regions.${picker.region.id}`) }) }
    : null;
  const options: PlaceOption[] =
    step === 'region' ? picker.regions
      : step === 'state' ? [...(whole ? [whole] : []), ...picker.states]
        : [...(picker.wholeState ? [picker.wholeState] : []), ...picker.municipalities.map((o) => ({ ...o, pick: () => take(o) }))];
  const stop = Math.max(options.findIndex((o) => o.selected), 0);
  const note = searching
    ? picker.status
    : step !== 'municipality' ? ''
      : !picker.state ? t('pick_state')
        : picker.names.loading ? t('loading') : picker.names.failed ? t('failed') : '';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      className="surface-light fixed inset-0 z-[1300] flex flex-col bg-paper text-base text-ink md:hidden"
    >
      <div className="px-4 pt-2">
        <div className="flex items-center justify-between">
          <h2 id={`${id}-title`} className="text-lg font-semibold">{t('title')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className={`-mr-3 grid h-11 w-11 place-items-center rounded-md ${RING}`}>
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-1 flex h-12 items-center rounded-lg border border-line-strong focus-within:border-terra-700">
          <Search className="ml-3.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            type="text"
            role="combobox"
            aria-label={t('label')}
            aria-autocomplete="list"
            aria-expanded={searching && results.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={searching && results.length > 0 ? `${id}-r${active}` : undefined}
            autoComplete="off"
            enterKeyHint="search"
            value={picker.query}
            placeholder={t('placeholder_short')}
            onChange={(e) => picker.setQuery(e.target.value)}
            onKeyDown={(e) => {
              const move = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
              if (move !== 0 && searching && results.length > 0) {
                e.preventDefault();
                picker.setActive((active + move + results.length) % results.length);
              } else if (e.key === 'Enter' && searching) {
                e.preventDefault();
                take(results[active]);
              }
            }}
            className="h-full w-full min-w-0 border-0 bg-transparent px-3 text-base placeholder:text-ink-muted focus:outline-none focus:ring-0"
          />
          {picker.query && (
            <button type="button" onClick={() => picker.setQuery('')} aria-label={t('clear')} className={`grid h-11 w-11 shrink-0 place-items-center rounded-md text-ink-muted ${RING}`}>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {!searching && (
          <div role="tablist" aria-label={t('menu')} className="flex border-b border-line">
            {steps.map((s, i) => (
              <button
                key={s}
                type="button"
                role="tab"
                id={`${id}-${s}`}
                aria-selected={s === step}
                aria-controls={`${id}-panel`}
                tabIndex={s === step ? 0 : -1}
                onClick={() => setStep(s)}
                onKeyDown={(e) => {
                  const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                  const to = steps[i + by];
                  if (by === 0 || !to) return;
                  e.preventDefault();
                  setStep(to);
                  document.getElementById(`${id}-${to}`)?.focus();
                }}
                className={`-mb-px min-h-12 flex-1 border-b-2 ${RING} ${s === step ? 'border-terra-800 font-semibold text-terra-800' : 'border-transparent text-ink-muted'}`}
              >
                {t(s)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        id={`${id}-panel`}
        role={searching ? undefined : 'tabpanel'}
        aria-labelledby={searching ? undefined : `${id}-${step}`}
        className="min-h-0 flex-1 overflow-y-auto px-2 py-2"
      >
        {(searching ? results.length : options.length) > 0 && (
          <div
            // A new step starts at its top.
            key={searching ? 'found' : `${step}-${scope}`}
            id={`${id}-list`}
            role="listbox"
            aria-label={searching ? t('results') : t(step)}
            onKeyDown={(e) => {
              const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
              if (by === 0 || searching) return;
              const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')];
              e.preventDefault();
              items[items.indexOf(e.target as HTMLElement) + by]?.focus();
            }}
          >
            {searching
              ? results.map((option, i) => {
                  const city = i >= picker.foundPlaces.length;
                  const shown = city ? { ...option, name: `${option.name}, ${getState(option.key.slice(0, 2))?.sigla ?? ''}`, note: undefined } : option;
                  return <Row key={option.key} id={`${id}-r${i}`} option={shown} active={i === active} onTake={() => take(option)} />;
                })
              : options.map((option, i) => <Row key={option.key} option={option} active={option.selected} tabIndex={i === stop ? 0 : -1} onTake={option.pick} />)}
          </div>
        )}
        <p role="status" className="px-3 text-ink-muted empty:hidden">{note}</p>
      </div>

      <div className="border-t border-line px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2.5">
        <p className="flex items-center gap-2 text-sm text-ink-muted"><BiogasDot />{t('key_short')}</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-2.5 min-h-12 w-full rounded-lg bg-terra-800 px-4 font-semibold text-white focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terra-600"
        >
          {props.picked && picker.state ? t('see') : t(seeKey(scope), { place: placeName(picker) })}
        </button>
      </div>
    </div>
  );
}

/** The place itself, without the municipality picked in it. */
const placeName = ({ path }: { path: string[] }) => path[path.length - 1];

export default function PlaceSheet(props: PlacePickerProps) {
  const t = useTranslations('Map.place');
  const [open, setOpen] = useState(false);
  const { place } = usePlacePicker(props, false);
  return (
    <div data-tour="map-search" className="min-w-0 max-w-full">
      <button
        type="button"
        data-tour="map-scope"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('open', { place })}
        onClick={() => setOpen(true)}
        className="surface-light map-btn flex min-h-11 max-w-full items-center gap-2 border border-line bg-paper px-3 text-sm font-semibold text-ink"
      >
        <Search className="h-4 w-4 shrink-0 text-terra-800" aria-hidden="true" />
        <span className="truncate">{place}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
      </button>
      {open && createPortal(<Sheet {...props} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}
