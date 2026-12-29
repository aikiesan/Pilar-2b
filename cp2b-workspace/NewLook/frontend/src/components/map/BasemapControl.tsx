'use client';

/**
 * BasemapControl — floating basemap switcher (map / satellite / terrain).
 *
 * A pure overlay: it only reports the chosen BasemapId upward. The actual
 * TileLayer swap happens inside MapComponent's MapContainer, since tile layers
 * must be children of the Leaflet map. Collapsed to a single pill by default so
 * it barely touches the map; taps open the four options. No dark canvas by
 * product decision — see data/basemaps.ts.
 */

import React, { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, ChevronDown, Map as MapIcon } from 'lucide-react';
import { BASEMAPS, BASEMAP_ORDER, type BasemapId } from '@/data/basemaps';

interface BasemapControlProps {
  value: BasemapId;
  onChange: (id: BasemapId) => void;
  /** At the map's foot (md up): the menu opens upward. */
  opensUp?: boolean;
}

export default function BasemapControl({ value, onChange, opensUp = false }: BasemapControlProps) {
  const t = useTranslations('Map.basemaps');
  const [open, setOpen] = useState(false);
  const active = BASEMAPS[value];

  return (
    <div className="surface-light relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={t('switch')}
        className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-3 py-1.5 map-btn border border-line bg-paper text-sm font-semibold text-ink transition-colors duration-100 hover:bg-paper-sunken"
      >
        <MapIcon className="h-4 w-4 shrink-0 text-terra-800" aria-hidden="true" />
        {/* The accessible name starts with the visible words (WCAG 2.5.3), then says which one is on. */}
        <span className="sr-only lg:not-sr-only">{t('heading')}</span>
        <span className="sr-only">: {t(active.id)}</span>
        <ChevronDown aria-hidden="true" className={`hidden h-4 w-4 shrink-0 text-ink-muted transition-transform lg:block ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="radiogroup"
          aria-label={t('heading')}
          className={`map-pop absolute right-0 z-20 ${opensUp ? 'bottom-full mb-1' : 'top-full mt-1'} flex min-w-[10rem] flex-col border border-line bg-paper p-1`}
        >
          {BASEMAP_ORDER.map((id) => {
            const b = BASEMAPS[id];
            const isActive = id === value;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => {
                  onChange(id);
                  setOpen(false);
                }}
                className={`flex min-h-11 items-center gap-2 px-3 py-1.5 text-left text-sm transition-colors duration-100 md:min-h-9 ${
                  isActive
                    ? 'bg-paper-sunken font-bold text-ink rounded-md'
                    : 'text-ink hover:bg-paper-sunken'
                }`}
              >
                <span className="flex-1">{t(b.id)}</span>
                {isActive && <Check className="h-4 w-4 text-terra-800" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
