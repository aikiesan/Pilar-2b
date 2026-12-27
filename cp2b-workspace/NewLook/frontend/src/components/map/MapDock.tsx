'use client';

/**
 * The map's docked panel (md and up): an 80 px rail of tabs and, beside it, the
 * chosen tab's heading and content in 284 px. It takes its own space at the
 * left of the map; folded, only the rail stays. The button that folds it is at
 * the panel's top, and the one that opens it at the rail's top.
 *
 * The rail is a vertical tablist: arrows, Home and End move the choice, and a
 * click on a tab opens a folded panel. Every tab's content stays mounted, so
 * a group left open is still open on the way back and the guided tour can find
 * a control before its tab shows.
 */
import { useEffect, useId, useRef, type ComponentType, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { BarChart3, BookOpen, Building2, Layers, Leaf, MapPin, PanelLeftClose, PanelLeftOpen, Radar } from 'lucide-react';

export const MAP_PANEL_TABS = ['potential', 'monitor', 'municipalities', 'project', 'layers', 'analyses', 'sources'] as const;
export type MapPanelTab = (typeof MAP_PANEL_TABS)[number];

const ICONS: Record<MapPanelTab, ComponentType<{ className?: string; strokeWidth?: number }>> = {
  potential: Leaf,
  monitor: BarChart3,
  municipalities: Building2,
  project: MapPin,
  layers: Layers,
  analyses: Radar,
  sources: BookOpen,
};

/** The panel's width beside the map: the rail (80 px) and the open panel (284 px). MapComponent holds this space while the panel loads. */
export const DOCK_WIDTH_CLASS = { open: 'w-[364px]', folded: 'w-[80px]' } as const;

const FOCUS =
  'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600';
/** A rail item: icon over its name. "Municípios" in semibold is 59 px, so 72 px leaves it 6 px at each side. */
export const RAIL_ITEM_CLASS = `flex min-h-[58px] w-[72px] flex-col items-center justify-center gap-1 rounded-[9px] text-center text-xs leading-[14px] transition-colors duration-100 ${FOCUS}`;
const FOLD_CLASS = `grid place-items-center rounded-md text-ink-muted transition-colors duration-100 hover:bg-paper-sunken hover:text-ink ${FOCUS}`;

export interface DockPanel {
  title: string;
  subtitle?: ReactNode;
  body: ReactNode;
}

export interface MapDockProps {
  /** Names the panel for a screen reader ("Biomassa · São Paulo"). */
  label: string;
  /** The tabs on offer; all of them unless the map leaves one out. */
  tabs?: readonly MapPanelTab[];
  tab: MapPanelTab;
  onTabChange: (tab: MapPanelTab) => void;
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  panels: Record<MapPanelTab, DockPanel>;
  /** The foot of the rail. */
  guide?: ReactNode;
}

export default function MapDock({ label, tabs = MAP_PANEL_TABS, tab, onTabChange, folded, onFoldedChange, panels, guide }: MapDockProps) {
  const t = useTranslations('Map');
  const id = useId();
  const buttons = useRef<Partial<Record<MapPanelTab, HTMLButtonElement | null>>>({});
  const opener = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLElement>(null);
  // The button pressed goes away with the fold: the focus moves to the one that undoes it.
  const follow = useRef(false);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    if (folded) opener.current?.focus();
    else dock.current?.querySelector<HTMLButtonElement>('[role="tabpanel"]:not([hidden]) [data-fold]')?.focus();
  }, [folded]);
  const fold = (next: boolean) => {
    follow.current = true;
    onFoldedChange(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const at = tabs.indexOf(tab);
    const next =
      event.key === 'ArrowDown' ? (at + 1) % tabs.length
        : event.key === 'ArrowUp' ? (at - 1 + tabs.length) % tabs.length
          : event.key === 'Home' ? 0
            : event.key === 'End' ? tabs.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    onTabChange(tabs[next]);
    buttons.current[tabs[next]]?.focus();
  };

  return (
    <aside
      ref={dock}
      aria-label={label}
      data-map-dock=""
      className={`surface-light hidden h-full shrink-0 border-r border-line bg-paper text-[13px] leading-[18px] text-ink md:flex ${folded ? DOCK_WIDTH_CLASS.folded : DOCK_WIDTH_CLASS.open}`}
    >
      <div className={`map-scroll flex shrink-0 flex-col items-center gap-1.5 overflow-y-auto bg-paper py-2 ${folded ? 'w-[79px]' : 'w-[80px] border-r border-line'}`}>
        {folded && (
          <button ref={opener} type="button" onClick={() => fold(false)} aria-label={t('panel.expand')} title={t('panel.expand')} className={`h-9 w-[72px] shrink-0 [@media(pointer:coarse)]:h-11 ${FOLD_CLASS}`}>
            <PanelLeftOpen className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
          </button>
        )}
        <div
          role="tablist"
          tabIndex={-1}
          aria-orientation="vertical"
          aria-label={t('panel.sections_aria')}
          data-tour="map-tabs"
          onKeyDown={onKeyDown}
          className="flex flex-col gap-1.5"
        >
          {tabs.map((item) => {
            const on = tab === item;
            const Icon = ICONS[item];
            return (
              <button
                key={item}
                ref={(el) => {
                  buttons.current[item] = el;
                }}
                type="button"
                role="tab"
                id={`${id}-tab-${item}`}
                aria-selected={on}
                aria-controls={`${id}-panel-${item}`}
                tabIndex={on ? 0 : -1}
                onClick={() => {
                  onTabChange(item);
                  if (folded) onFoldedChange(false);
                }}
                className={`${RAIL_ITEM_CLASS} ${on ? 'bg-[rgb(var(--terra)/0.11)] font-semibold text-terra-800' : 'text-ink-muted hover:bg-paper-sunken hover:text-ink'}`}
              >
                <Icon className="h-6 w-6" strokeWidth={1.7} aria-hidden="true" />
                {t(`panels.${item}`)}
              </button>
            );
          })}
        </div>
        <div className="mt-auto">{guide}</div>
      </div>

      <div className={folded ? 'hidden' : 'flex min-w-0 flex-1 flex-col'} hidden={folded}>
        {tabs.map((item) => (
          <div
            key={item}
            role="tabpanel"
            id={`${id}-panel-${item}`}
            aria-labelledby={`${id}-tab-${item}`}
            hidden={tab !== item}
            className={tab === item ? 'map-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-4 pt-3' : 'hidden'}
          >
            <div className="flex items-start">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold leading-6 text-ink">{panels[item].title}</h2>
              </div>
              <button
                type="button"
                data-fold=""
                onClick={() => fold(true)}
                aria-label={t('panel.collapse')}
                title={t('panel.collapse')}
                className={`-mr-2 -mt-0.5 h-7 w-7 shrink-0 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 ${FOLD_CLASS}`}
              >
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
              </button>
            </div>
            {panels[item].subtitle && <p className="mt-0.5 text-ink-muted">{panels[item].subtitle}</p>}
            <div className="mt-3">{panels[item].body}</div>
          </div>
        ))}
      </div>
    </aside>
  );
}
