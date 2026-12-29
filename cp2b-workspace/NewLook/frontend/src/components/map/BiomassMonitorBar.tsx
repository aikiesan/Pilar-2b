'use client';

/**
 * BiomassMonitorBar: the Biomass Monitor on phones, a pill in the ribbon over
 * the map. It opens the crop, year and quantity, the
 * fixed source and the colour scale (MonitorControls). From md up the docked
 * panel has its own Monitor tab (MonitorPanel).
 *
 * In SP and MG a crop is optional ("nenhuma" = the biogas map); Brasil always
 * paints one, so it offers neither "nenhuma" nor the ×. The bar holds no state
 * of its own beyond being open: the caller binds it to the scope's view.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Palette, Sprout, X } from 'lucide-react';
import { cropKey } from '@/features/monitor/lib/keys';
import { feedstockUnit } from '@/lib/feedstock';
import MonitorControls, { PaletteRadios, type MonitorBinding } from './MonitorControls';

export interface BiomassMonitorBarProps extends MonitorBinding {
  /**
   * Off while the Monitor is switched off (production today): the pill keeps
   * only the colour scale, which used to live in the thematic menu, so the
   * map does not lose its palette picker; no crop, no request.
   */
  monitor?: boolean;
}

export default function BiomassMonitorBar({
  crops,
  missingCrops,
  pick,
  years,
  preliminaryYears,
  allowNone,
  hasSatellite,
  hasRatio,
  monitorHref,
  loading = false,
  onOpen,
  onChange,
  onClear,
  feed,
  time,
  monitor = true,
}: BiomassMonitorBarProps) {
  const t = useTranslations('Map.monitor_bar');
  const tm = useTranslations('monitor');
  const tPalettes = useTranslations('Map.palettes');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const cropLabel = (code: string) => (tm.has(`crops.${cropKey(code)}`) ? tm(`crops.${cropKey(code)}`) : code);
  const feedVar = monitor ? feed?.pick.variable ?? null : null;
  const painted = monitor && (pick.crop !== null || feedVar !== null);
  const title = monitor ? t('title') : tPalettes('heading');
  const summary = !painted
    ? title
    : feedVar
      ? [t(`feedstock.${feedVar}`), t(`quantity_short.${feedstockUnit(feedVar)}`), feed?.pick.year ?? ''].filter(Boolean).join(' · ')
      : [cropLabel(pick.crop as string), tm(`metrics.${pick.qty}`), pick.year ?? ''].filter(Boolean).join(' · ');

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
    <div ref={rootRef} className="surface-light relative flex items-stretch gap-1">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={summary}
        className={`flex min-h-11 max-w-[16rem] items-center gap-2 map-btn border border-line px-3 text-sm font-semibold transition-colors duration-100 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600 ${
          open ? 'bg-paper-sunken text-ink' : 'bg-paper text-ink hover:bg-paper-sunken'
        }`}
      >
        {monitor ? (
          <Sprout className="h-4 w-4 shrink-0 text-terra-800" aria-hidden="true" />
        ) : (
          <Palette className="h-4 w-4 shrink-0 text-terra-800" aria-hidden="true" />
        )}
        {/* Always the tool's own name: what it paints is in the legend, and in the title here. */}
        <span className="truncate">{title}</span>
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
          className="flex min-h-11 min-w-11 items-center justify-center map-btn border border-line bg-paper text-ink-muted hover:bg-paper-sunken hover:text-ink focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={title}
          // Opens rightwards: the ribbon starts at the screen's edge.
          className="map-pop absolute left-0 top-full z-20 mt-1 max-h-[70vh] w-80 max-w-[calc(100vw-1rem)] space-y-3 overflow-y-auto border border-line bg-paper p-3"
        >
          {monitor && (
            <MonitorControls
              time={time}
              crops={crops}
              missingCrops={missingCrops}
              pick={pick}
              years={years}
              preliminaryYears={preliminaryYears}
              allowNone={allowNone}
              hasSatellite={hasSatellite}
              hasRatio={hasRatio}
              monitorHref={monitorHref}
              loading={loading}
              onChange={onChange}
              onClear={onClear}
              feed={feed}
            />
          )}
          <PaletteRadios />
        </div>
      )}
    </div>
  );

  return (
    <div className="surface-light pointer-events-auto w-full max-w-full border-b border-r border-line bg-paper">
      <div className="relative z-10 flex max-w-full flex-nowrap items-center gap-1 px-2 py-1">{pill}</div>
    </div>
  );
}
