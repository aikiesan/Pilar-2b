'use client';

/**
 * The map's left window in the Brazil scope: the same chrome as
 * DesktopLeftPanel (a 320 px card floating over the map, square corners, an ink
 * frame, a 3 px head rule, folding to a 44 px strip), holding the Biomass
 * Monitor's view controls (ControlFields) and, while the release is synthetic
 * test data, its banner. SP and MG keep DesktopLeftPanel.
 *
 * BrazilControls is the window's body alone; the phones' Filters sheet shows
 * it too. Only one of the two is on the page at a time (the window from md
 * up, the sheet below), so the controls' ids stay unique.
 */
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronsLeft, ChevronsRight, SlidersHorizontal } from 'lucide-react';
import ControlFields from '@/features/monitor/components/ControlFields';
import StateNote from '@/features/monitor/components/StateNote';
import SyntheticBanner from '@/features/monitor/components/SyntheticBanner';
import type { BrazilView } from './useBrazilView';

const FOCUS =
  'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600';

export function BrazilControls({ view }: { view: BrazilView }) {
  const { releases, crops } = view;
  return (
    <div className="flex flex-col gap-3">
      <SyntheticBanner label={view.label} />
      {releases.error ? (
        <StateNote error={releases.error} onRetry={() => releases.refetch()} />
      ) : crops.data ? (
        <ControlFields
          state={view.state}
          crops={crops.data.crops}
          years={view.years}
          preliminaryYears={view.preliminaryYears}
          onChange={view.update}
          // /map paints PAM, filled (the Biomass Monitor bar's view); the Monitor page keeps both.
          hide={['source', 'display']}
        />
      ) : (
        <StateNote error={crops.error} loading={!crops.error} onRetry={() => crops.refetch()} />
      )}
    </div>
  );
}

export default function BrazilLeftPanel({
  view,
  collapsed,
  onCollapsedChange,
}: {
  view: BrazilView;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}) {
  const t = useTranslations('Map');
  // Opening from the strip unmounts its button: focus moves into the panel instead of falling to <body>.
  const bodyRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef(false);
  useEffect(() => {
    if (!collapsed && focusOnOpen.current) {
      focusOnOpen.current = false;
      bodyRef.current?.focus();
    }
  }, [collapsed]);

  return (
    <aside
      aria-label={t('brazil.panel_title')}
      className={`surface-light absolute left-3 top-3 z-[1000] hidden md:flex flex-col bg-paper border border-t-[3px] border-ink overflow-hidden ${
        collapsed ? 'w-11' : 'bottom-3 w-[320px]'
      }`}
    >
      <div className={`flex items-center border-b border-ink flex-shrink-0 h-12 ${collapsed ? 'justify-center' : 'px-2'}`}>
        {!collapsed && (
          <span className="text-sm font-bold text-ink truncate flex-1 px-1">{t('brazil.panel_title')}</span>
        )}
        <button
          type="button"
          onClick={() => onCollapsedChange(!collapsed)}
          className={`flex h-8 w-8 items-center justify-center text-ink transition-colors duration-100 hover:bg-paper-sunken flex-shrink-0 ${FOCUS} ${collapsed ? '' : 'ml-auto'}`}
          title={collapsed ? t('panel.expand') : t('panel.collapse')}
          aria-label={collapsed ? t('panel.expand') : t('panel.collapse')}
        >
          {collapsed ? (
            <ChevronsRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <ChevronsLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          )}
        </button>
      </div>

      {collapsed ? (
        <nav aria-label={t('panel.sections_aria')} className="flex flex-col py-1">
          <button
            type="button"
            onClick={() => {
              focusOnOpen.current = true;
              onCollapsedChange(false);
            }}
            className={`flex h-11 w-full items-center justify-center text-ink transition-colors duration-100 hover:bg-paper-sunken ${FOCUS}`}
            title={t('brazil.controls')}
            aria-label={t('brazil.controls')}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      ) : (
        <div ref={bodyRef} tabIndex={-1} className="flex-1 min-h-0 overflow-y-auto px-3 py-3 focus:outline-none">
          <BrazilControls view={view} />
        </div>
      )}
    </aside>
  );
}
