'use client';

/**
 * BiomassMonitorBar: the Biomass Monitor over the map, in place of "Mapas
 * temáticos" (Lucas, 2026-12-10). It sets what biomass the map paints, and
 * nothing more: the crop, the year, the quantity (área, produção, resíduo),
 * with the source shown as a fixed label (PAM, IBGE). The colour scale sits at
 * the end of the same popover, as it did in the thematic menu: it styles
 * whichever map is on.
 *
 * Desktop ('row'): one compact pill in the map's top row, the footprint the
 * thematic menu had, so the row never overflows between 768 and 1280 px. It
 * reads "Biomass Monitor" when off and names the painted view when on
 * ("Cana-de-açúcar · Área · 2024"), with an × that goes back to the biogas map.
 * Phones ('ribbon'): the same pill in the ribbon over the map, which folds to
 * its title like the thematic ribbon did.
 *
 * In SP and MG a crop is optional ("nenhuma" = the biogas map); Brasil always
 * paints one, so it offers neither "nenhuma" nor the ×. The bar holds no state
 * of its own beyond being open: the caller binds it to the scope's view.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight, Palette, Sprout, X } from 'lucide-react';
import type { Metric } from '@/features/monitor/api/types';
import Segmented from '@/features/monitor/components/Segmented';
import YearStepper from '@/features/monitor/components/YearStepper';
import { cropKey } from '@/features/monitor/lib/keys';
import { MAP_PALETTES } from '@/lib/mapMetrics';
import { useMapPalette } from '@/hooks/useMapPalette';
import { FEEDSTOCK_GROUPS, feedstockSource, feedstockUnit, isFeedstock, type FeedstockGroup } from '@/lib/feedstock';
import type { CropPick } from './useCropMap';
import type { FeedstockPick } from './useFeedstockView';

export interface BiomassMonitorBarProps {
  variant: 'row' | 'ribbon';
  crops: Array<{ code: string; has_residue: boolean }>;
  pick: CropPick;
  years: number[];
  preliminaryYears: number[];
  /** SP and MG: a crop is optional ("nenhuma" goes back to the biogas map). Brasil: always one. */
  allowNone: boolean;
  loading?: boolean;
  onOpen: () => void;
  onChange: (patch: Partial<CropPick>) => void;
  onClear: () => void;
  /**
   * Herds, aquaculture and urban waste (PPM and SNIS, every scope). Picking
   * one paints it in place of a crop; the caller keeps the two exclusive.
   */
  feed?: {
    pick: FeedstockPick;
    years: number[];
    onChange: (patch: Partial<FeedstockPick>) => void;
  };
  /**
   * Off while the Monitor is switched off (production today): the pill keeps
   * only the colour scale, which used to live in the thematic menu, so the
   * map does not lose its palette picker; no crop, no request.
   */
  monitor?: boolean;
  /** Phones: the ribbon folds to its title. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

const QUANTITIES: readonly Metric[] = ['area', 'production', 'residue'];

function PaletteRadios() {
  const tPalettes = useTranslations('Map.palettes');
  const [palette, setPalette] = useMapPalette();
  const ids = Object.values(MAP_PALETTES).map((p) => p.id);
  return (
    <section className="mt-2 border-t border-line pt-2" aria-label={tPalettes('heading')}>
      <p className="pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">{tPalettes('heading')}</p>
      <div
        className="grid grid-cols-3 gap-1"
        role="radiogroup"
        aria-label={tPalettes('group_aria')}
        onKeyDown={(e) => {
          // Radio-group keys: arrows move the choice, focus follows it.
          const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
          if (step === 0) return;
          e.preventDefault();
          const next = ids[(ids.indexOf(palette) + step + ids.length) % ids.length];
          setPalette(next);
          e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[ids.indexOf(next)]?.focus();
        }}
      >
        {Object.values(MAP_PALETTES).map((p) => {
          const checked = palette === p.id;
          const name = tPalettes(`${p.id}.label`);
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => setPalette(p.id)}
              title={`${name} — ${tPalettes(`${p.id}.note`)}`}
              className={`flex min-h-11 flex-col justify-center border p-1 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 ${
                checked ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-line-strong'
              }`}
            >
              <span aria-hidden="true" className="block h-2.5 w-full" style={{ background: `linear-gradient(to right, ${p.ramp.join(',')})` }} />
              <span className="mt-0.5 block truncate text-[10px] font-medium text-ink-muted">{name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function BiomassMonitorBar({
  variant,
  crops,
  pick,
  years,
  preliminaryYears,
  allowNone,
  loading = false,
  onOpen,
  onChange,
  onClear,
  feed,
  monitor = true,
  collapsed = false,
  onToggleCollapsed,
}: BiomassMonitorBarProps) {
  const t = useTranslations('Map.monitor_bar');
  const tm = useTranslations('monitor');
  const tPalettes = useTranslations('Map.palettes');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const cropLabel = (code: string) => (tm.has(`crops.${cropKey(code)}`) ? tm(`crops.${cropKey(code)}`) : code);
  const current = crops.find((c) => c.code === pick.crop);
  const feedVar = monitor ? feed?.pick.variable ?? null : null;
  const painted = monitor && (pick.crop !== null || feedVar !== null);
  const title = monitor ? t('title') : tPalettes('heading');
  const summary = !painted
    ? title
    : feedVar
      ? [t(`feedstock.${feedVar}`), t(`quantity_short.${feedstockUnit(feedVar)}`), feed?.pick.year ?? ''].filter(Boolean).join(' · ')
      : [cropLabel(pick.crop as string), tm(`metrics.${pick.qty}`), pick.year ?? ''].filter(Boolean).join(' · ');
  // Below xl the map's top row is too narrow for the whole summary: the pill
  // names the biomass alone, and the full summary stays in its title.
  const short = !painted ? title : feedVar ? t(`feedstock.${feedVar}`) : cropLabel(pick.crop as string);
  const pickBiomass = (value: string) => {
    if (isFeedstock(value)) feed?.onChange({ variable: value, year: null });
    else if (value) onChange({ crop: value });
    else onClear();
  };

  // Click-away and Escape close the popover; focus goes back to the pill.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open && monitor) onOpen();
    setOpen((o) => !o);
  };

  const pill = (
    <div ref={rootRef} className="surface-light relative flex items-stretch">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={summary}
        className={`flex min-h-11 max-w-[16rem] items-center gap-2 border border-ink px-3 text-sm font-semibold transition-colors duration-100 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600 ${
          open ? 'bg-paper-sunken text-ink' : 'bg-paper text-ink hover:bg-paper-sunken'
        }`}
      >
        {monitor ? (
          <Sprout className="h-4 w-4 shrink-0 text-terra-800" aria-hidden="true" />
        ) : (
          <Palette className="h-4 w-4 shrink-0 text-terra-800" aria-hidden="true" />
        )}
        <span className="truncate xl:hidden">{short}</span>
        <span className="hidden truncate xl:inline">{summary}</span>
        <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {painted && allowNone && (
        <button
          type="button"
          onClick={() => {
            onClear();
            setOpen(false);
          }}
          aria-label={t('clear')}
          title={t('clear')}
          className="flex min-h-11 min-w-11 items-center justify-center border border-l-0 border-ink bg-paper text-ink-muted hover:bg-paper-sunken hover:text-ink focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={title}
          // Anchored to the pill's right edge from md up: the pill sits at the
          // right end of the row's left group, so a popover opening rightwards
          // ran off the screen. Phones keep the left edge (the ribbon's start).
          className="map-pop absolute left-0 top-full z-20 mt-1 max-h-[70vh] w-80 max-w-[calc(100vw-1rem)] space-y-3 overflow-y-auto border border-ink bg-paper p-3 md:left-auto md:right-0"
        >
          {monitor && (
          <>
          <div>
            <label htmlFor="monitor-bar-crop" className="mb-1 block text-[0.8125rem] text-ink-muted">
              {feed ? t('biomass') : t('crop')}
            </label>
            <select
              id="monitor-bar-crop"
              value={feedVar ?? pick.crop ?? ''}
              disabled={loading && crops.length === 0 && !feed}
              onChange={(e) => pickBiomass(e.target.value)}
              className="min-h-10 w-full border border-ink bg-paper px-3 text-[0.9375rem] text-ink focus-ring"
            >
              {allowNone && <option value="">{t('none')}</option>}
              {loading && crops.length === 0 && <option value="" disabled>{t('loading')}</option>}
              {feed ? (
                <>
                  <optgroup label={t('groups.crops')}>
                    {crops.map((c) => (
                      <option key={c.code} value={c.code}>
                        {cropLabel(c.code)}
                      </option>
                    ))}
                  </optgroup>
                  {(Object.keys(FEEDSTOCK_GROUPS) as FeedstockGroup[]).map((group) => (
                    <optgroup key={group} label={t(`groups.${group}`)}>
                      {FEEDSTOCK_GROUPS[group].map((v) => (
                        <option key={v} value={v}>
                          {t(`feedstock.${v}`)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </>
              ) : (
                crops.map((c) => (
                  <option key={c.code} value={c.code}>
                    {cropLabel(c.code)}
                  </option>
                ))
              )}
            </select>
          </div>
          {feedVar && feed && (
            <>
              <YearStepper years={feed.years} value={feed.pick.year} preliminary={[]} onChange={(year) => feed.onChange({ year })} />
              <p className="text-[0.8125rem] text-ink-muted">
                {t('quantity')}: <span className="font-semibold text-ink">{t(`quantity_long.${feedstockUnit(feedVar)}`)}</span>
              </p>
            </>
          )}
          {painted && !feedVar && (
            <>
              <YearStepper years={years} value={pick.year} preliminary={preliminaryYears} onChange={(year) => onChange({ year })} />
              <div>
                <span className="mb-1 block text-[0.8125rem] text-ink-muted">{t('quantity')}</span>
                <Segmented<Metric>
                  label={t('quantity')}
                  value={pick.qty}
                  onChange={(qty) => onChange({ qty })}
                  options={QUANTITIES.map((m) => ({
                    value: m,
                    label: tm(`metrics.${m}`),
                    disabled: m === 'residue' && !current?.has_residue,
                    reason: t('residue_off'),
                  }))}
                />
              </div>
            </>
          )}
          {!painted && (
            <div>
              <span className="mb-1 block text-[0.8125rem] text-ink-muted">{t('quantity')}</span>
              <Segmented<Metric>
                label={t('quantity')}
                value={pick.qty}
                onChange={(qty) => onChange({ qty })}
                options={QUANTITIES.map((m) => ({ value: m, label: tm(`metrics.${m}`), disabled: true, reason: t('none') }))}
              />
            </div>
          )}
          <p className="text-[0.8125rem] text-ink-muted">
            {t('source_label')}:{' '}
            <span className="font-semibold text-ink">{feedVar ? t(`sources.${feedstockSource(feedVar)}`) : t('source')}</span>
          </p>
          </>
          )}
          <PaletteRadios />
        </div>
      )}
    </div>
  );

  if (variant === 'row') return pill;

  // Phones: the ribbon over the map, folding to its title.
  return (
    <div className={`surface-light pointer-events-auto max-w-full border-b border-r border-line bg-paper-raised/95 backdrop-blur ${collapsed ? 'w-fit' : 'w-full'}`}>
      <div className="relative z-10 flex max-w-full flex-nowrap items-center gap-1 px-1 py-1">
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 px-1 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600"
          title={collapsed ? t('show') : t('hide')}
          aria-expanded={!collapsed}
          aria-label={`${t('title')}${collapsed ? '' : ` — ${t('hide')}`}`}
        >
          <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
          {collapsed ? <ChevronRight className="h-3 w-3" aria-hidden="true" /> : <ChevronDown className="h-3 w-3" aria-hidden="true" />}
        </button>
        {!collapsed && pill}
      </div>
    </div>
  );
}
