'use client';

/**
 * Where the map's legends sit from md up: one small box at the map's bottom
 * left, beside the docked panel, whatever tab is open. Every legend the map
 * needs stacks in it (the painted scale, the plants, MapBiomas), so none
 * floats on its own; inside, the cards lose their frame and their own fold
 * (.map-legend-dock in globals.css), since the box minimises them together.
 * The source of the painted values closes it.
 */
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronUp, Minus } from 'lucide-react';
import Cite from '@/components/mandate/Cite';
import { useDataSources, useDescribeSource } from '@/hooks/useDataSources';
import { layerSources } from '@/lib/dataSources';

/** What the open box takes of the map's left side: left-3, its 212 px and a 12 px gap. */
export const LEGEND_CLEAR = 236;

const FRAME = 'surface-light absolute bottom-10 left-3 z-[500] border border-line bg-paper text-ink map-float';
const FOCUS = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terra-600';

export default function MapLegendDock({ children, source, sourceLayer, open, onOpenChange }: {
  children: ReactNode;
  /** The source by name, when the painted view serves it ("PAM (IBGE)"). */
  source?: string;
  /** Otherwise the layer whose registered sources are cited. */
  sourceLayer?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('Map');
  const catalog = useDataSources();
  const describe = useDescribeSource();
  const cited = !source && sourceLayer ? layerSources(catalog, sourceLayer) : undefined;

  if (!open) {
    return (
      <button
        type="button"
        data-tour="map-legend"
        aria-expanded={false}
        aria-label={t('legend.expand')}
        title={t('legend.expand')}
        onClick={() => onOpenChange(true)}
        className={`${FRAME} flex h-7 items-center gap-1.5 px-2.5 text-xs font-semibold hover:bg-paper-sunken [@media(pointer:coarse)]:h-11 ${FOCUS}`}
      >
        {t('legend.title')}
        <ChevronUp className="h-3 w-3 text-ink-muted" aria-hidden="true" />
      </button>
    );
  }
  return (
    <div data-testid="map-legend-box" data-tour="map-legend" className={`map-legend-dock w-[212px] ${FRAME}`}>
      <button
        type="button"
        aria-expanded
        aria-label={t('legend.collapse')}
        title={t('legend.collapse')}
        onClick={() => onOpenChange(false)}
        className={`absolute right-1 top-1 z-10 grid h-6 w-6 place-items-center rounded text-ink-muted hover:bg-paper-sunken hover:text-ink [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 ${FOCUS}`}
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <div className="map-scroll max-h-[min(60vh,26rem)] overflow-y-auto px-2.5 py-2">
        <div className="space-y-2">{children}</div>
        {(source || (cited && cited.length > 0)) && (
          <p className="mt-1 text-[11px] leading-4 text-ink-muted">
            {t('monitor_bar.source_label')}: {source ?? <Cite sources={cited} describe={describe} className="[&>*]:!border-0 [&>*]:!bg-transparent [&>*]:!p-0 [&>*]:text-[11px] [&>*]:leading-4 [&>*]:!text-ink-muted [&>a]:underline [&>a]:underline-offset-2" />}
          </p>
        )}
      </div>
    </div>
  );
}
