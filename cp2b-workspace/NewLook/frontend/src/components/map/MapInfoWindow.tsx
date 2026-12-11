'use client';

/**
 * The map's right window (desktop): the data of the municipality the reader
 * clicked. It exists only while one is picked. A 340 px card under the map's
 * control row (which keeps its own alignment), in the Biomass Monitor's style:
 * square corners, an ink frame, a 3 px head rule. As tall as its content, at
 * most down to the map's foot; it scrolls inside, never the page. The series,
 * sources and checks of the national biomass layer join it later as tabs.
 *
 * The legends are not here: they stay compact cards floating over the map.
 *
 * Minimised, it is a 44 px strip at the same edge that brings it back. A click
 * on the map outside any municipality minimises it; a new pick opens it.
 */
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronsLeft, MapPin } from 'lucide-react';

/** The profile's heading id: the map moves focus there after a pick (WCAG 2.4.3). */
export const PROFILE_TITLE_ID = 'map-profile-title';

const FOCUS =
  'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600';

export default function MapInfoWindow({
  folded,
  onFoldedChange,
  municipality,
}: {
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  /** The picked municipality's profile; null when none is picked. */
  municipality: ReactNode;
}) {
  const t = useTranslations('Map.info');

  if (folded) {
    return (
      <nav
        aria-label={t('label')}
        className="surface-light absolute right-3 top-[var(--map-top-clear,4rem)] z-[1000] hidden w-11 flex-col border border-t-[5px] border-ink border-t-ochre-500 map-card bg-paper md:flex"
      >
        <button
          type="button"
          onClick={() => onFoldedChange(false)}
          aria-label={t('unfold')}
          title={t('unfold')}
          className={`flex h-12 items-center justify-center border-b border-ink text-ink transition-colors duration-100 hover:bg-paper-sunken ${FOCUS}`}
        >
          <ChevronsLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <span className="flex h-11 items-center justify-center text-ink-muted" aria-hidden="true">
          <MapPin className="h-4 w-4" strokeWidth={1.5} />
        </span>
      </nav>
    );
  }

  return (
    <section
      aria-label={t('label')}
      className="surface-light absolute right-3 top-[var(--map-top-clear,4rem)] z-[1000] hidden max-h-[calc(100%-var(--map-top-clear,4rem)-0.75rem)] w-[340px] flex-col border border-t-[5px] border-ink border-t-ochre-500 map-card [&_#map-profile-title]:text-ochre-800 bg-paper text-ink md:flex"
    >
      {/* No bar of its own: the profile's header carries the minimise and close buttons. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {municipality ?? <p className="p-4 text-sm text-ink-muted">{t('empty_municipality')}</p>}
      </div>
    </section>
  );
}
