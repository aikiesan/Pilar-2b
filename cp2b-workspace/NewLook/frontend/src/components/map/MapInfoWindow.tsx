'use client';

/**
 * The picked place's full profile (md and up): the short card (MapResultCard)
 * opens it in the same slot, and its minimise button goes back to the card. As
 * tall as its content, at most down to the map's foot; it scrolls inside,
 * never the page. The profile's own header carries both of its buttons.
 */
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { MAP_PLACE_CLASS } from './mapWindowShell';

/** The profile's heading id: the map moves focus there after a pick (WCAG 2.4.3). */
export const PROFILE_TITLE_ID = 'map-profile-title';

export default function MapInfoWindow({ children }: { children: ReactNode }) {
  const t = useTranslations('Map.info');
  return (
    <section aria-label={t('label')} className={`${MAP_PLACE_CLASS} [&_#map-profile-title]:text-ochre-800`}>
      {children}
    </section>
  );
}
