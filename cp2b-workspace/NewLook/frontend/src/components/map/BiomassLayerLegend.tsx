'use client';

/**
 * The key to the symbols on the map: each layer that is on and drawn over the
 * municipalities, its symbol and its name, as in the Camadas list. The areas
 * the map paints itself (municipalities, regions, land use) have their own keys.
 */
import { useTranslations } from 'next-intl';
import LayerSymbol from './LayerSymbol';
import { hasSymbolKey } from '@/lib/mapLayers';

export default function BiomassLayerLegend({ layerIds }: { layerIds: readonly string[] }) {
  const t = useTranslations('Map');
  const shown = layerIds.filter(hasSymbolKey);
  if (shown.length === 0) return null;
  return (
    <div data-legend-root="" data-testid="biomass-layer-legend" className="surface-light map-card w-56 rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink">
      <ul aria-label={t('legend.on_map')} className="m-0 list-none space-y-0.5 p-0">
        {shown.map((id) => (
          <li key={id} className="flex min-h-5 items-center gap-2">
            <LayerSymbol id={id} />
            {t(`layerNames.${id}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}
