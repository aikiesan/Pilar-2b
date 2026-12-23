'use client';

/**
 * The Camadas tab: the basemap as three small pictures, then four groups of
 * layers, two open at most so the page never scrolls. A row is a box, the
 * symbol the map draws, the name, the count in the scope and an (i): what the
 * layer is and where it comes from, in the small note beside the panel.
 */
import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronRight, Factory, MapPinned, Signpost, UtilityPole, type LucideIcon } from 'lucide-react';
import { BASEMAP_ORDER, type BasemapId } from '@/data/basemaps';
import { useDataSources } from '@/hooks/useDataSources';
import { useFormat } from '@/hooks/useFormat';
import { useLayerCounts, type LayerScope } from '@/hooks/useLayerCounts';
import { layerSources } from '@/lib/dataSources';
import { MG_BETA_LAYER_ID } from '@/lib/mapScope';
import type { Messages } from '@/types/i18n';
import LayerSymbol from './LayerSymbol';
import SourceNote from './SourceNote';
import { CheckRow, HAIRLINE, InfoNote } from './panelParts';

type LayerId = keyof Messages['Map']['layerNames'];
type GroupKey = keyof Messages['Map']['layerGroups'];

export const LAYER_GROUPS: readonly { key: GroupKey; icon: LucideIcon; ids: readonly LayerId[] }[] = [
  { key: 'plants', icon: Factory, ids: ['biogas_plant', 'ethanol_plant', 'biomass_thermal_plant', 'biodiesel_plant', 'slaughterhouse'] },
  {
    key: 'gas',
    icon: Signpost,
    ids: ['gas_pipeline_transport', 'gas_pipeline_distribution', 'gas_pipeline_outflow', 'gas_delivery_point', 'compression_station', 'gas_processing_unit'],
  },
  { key: 'energy', icon: UtilityPole, ids: ['substation', 'transmission_line', 'etes', 'highway_federal', 'highway_state', 'railways'] },
  {
    key: 'territory',
    icon: MapPinned,
    ids: ['municipalities', MG_BETA_LAYER_ID, 'intermediate-regions', 'mapbiomas', 'protected_area_state', 'indigenous_territory', 'settlement'],
  },
];
/** The CP2B base exists for the two states; every other locked layer, for São Paulo. */
const TWO_STATES: ReadonlySet<string> = new Set(['municipalities', MG_BETA_LAYER_ID]);

/** The basemaps in small: a road, fields from above, relief. */
const THUMB: Record<BasemapId, string> = {
  mapa: 'linear-gradient(115deg,#f2efe9 0 45%,#f7c98b 45% 50%,#f2efe9 50% 72%,#aad3df 72%)',
  satelite: 'linear-gradient(115deg,#3d5a34 0 40%,#6b6a3f 40% 70%,#1f3d57 70%)',
  terreno: 'linear-gradient(115deg,#dfe8c8 0 35%,#c5b48d 35% 60%,#e9e2c9 60%)',
};

export interface PanelLayer {
  id: string;
  name: string;
  visible: boolean;
  /** Listed off, with this reason (Brasil: a layer loaded for São Paulo only). */
  disabledReason?: string;
}

export interface LayersPanelProps {
  layers: readonly PanelLayer[];
  onLayerToggle: (id: string, visible: boolean) => void;
  scope: LayerScope;
  basemap: BasemapId;
  onBasemapChange: (id: BasemapId) => void;
  opacity: number;
  onOpacityChange: (value: number) => void;
  /** The tab is the open one. The panel keeps every tab mounted, and the counts wait for this one to be seen. */
  inView?: boolean;
}

function BasemapPictures({ value, onChange }: { value: BasemapId; onChange: (id: BasemapId) => void }) {
  const t = useTranslations('Map.basemaps');
  const name = useId();
  return (
    <div data-tour="map-basemap" role="radiogroup" aria-label={t('heading')} className="grid grid-cols-3 gap-2">
      {BASEMAP_ORDER.map((id) => (
        <label key={id} className={`cursor-pointer text-center ${id === value ? 'font-semibold text-terra-800' : 'text-ink'}`}>
          <input type="radio" name={name} checked={id === value} onChange={() => onChange(id)} className="peer sr-only" />
          <span
            aria-hidden="true"
            style={{ backgroundImage: THUMB[id] }}
            className={`mb-0.5 block h-[26px] rounded-[5px] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-terra-600 [@media(pointer:coarse)]:h-7 ${
              id === value ? 'ring-2 ring-terra-800' : 'ring-1 ring-line'
            }`}
          />
          {t(id)}
        </label>
      ))}
    </div>
  );
}

export default function LayersPanel({ layers, onLayerToggle, scope, basemap, onBasemapChange, opacity, onOpacityChange, inView = true }: LayersPanelProps) {
  const t = useTranslations('Map');
  const format = useFormat();
  const catalog = useDataSources();
  const id = useId();
  // In the order they were opened: the third closes the first.
  const [opened, setOpened] = useState<readonly GroupKey[]>(['plants', 'gas']);
  const toggle = (key: GroupKey) =>
    setOpened((open) => (open.includes(key) ? open.filter((k) => k !== key) : [...open, key].slice(-2)));
  const inSight = LAYER_GROUPS.filter((g) => opened.includes(g.key)).flatMap((g) => g.ids);
  const { counts, missing } = useLayerCounts(scope, inSight, inView);

  const why = (layer: PanelLayer): string | undefined => {
    if (layer.disabledReason !== undefined) return TWO_STATES.has(layer.id) ? t('panel.only_sp_mg') : t('panel.only_sp');
    // A layer already on (an analysis brought it) can always be turned off.
    return missing.has(layer.id) && !layer.visible ? t('panel.no_data') : undefined;
  };

  const opacityPct = (((opacity - 0.3) / 0.7) * 100).toFixed(1);

  return (
    <>
      <BasemapPictures value={basemap} onChange={onBasemapChange} />
      <hr className={HAIRLINE} />
      {LAYER_GROUPS.map(({ key, icon: Icon, ids }) => {
        const items = ids.map((layerId) => layers.find((l) => l.id === layerId)).filter((l): l is PanelLayer => l !== undefined);
        if (items.length === 0) return null;
        const open = opened.includes(key);
        const on = items.filter((l) => l.visible).length;
        return (
          <div key={key}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`${id}-${key}`}
              onClick={() => toggle(key)}
              className="flex min-h-[30px] w-full items-center gap-2 text-left text-[0.8125rem] font-semibold text-ink hover:text-terra-800 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11"
            >
              <Icon className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.7} aria-hidden="true" />
              <span className="flex-1">{t(`layerGroups.${key}`)}</span>
              {on > 0 && <span className="text-xs font-normal text-ink-muted">{t('panel.on_of', { on, total: items.length })}</span>}
              <ChevronRight className={`h-3 w-3 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
            </button>
            <div id={`${id}-${key}`} hidden={!open} className="pb-1">
              {open && items.map((layer) => {
                const layerId = layer.id as LayerId;
                const count = counts[layer.id];
                return (
                  <CheckRow
                    key={layer.id}
                    label={layer.name}
                    symbol={<LayerSymbol id={layer.id} />}
                    on={layer.visible}
                    off={why(layer)}
                    count={count === undefined ? undefined : format.number(count)}
                    onToggle={() => onLayerToggle(layer.id, !layer.visible)}
                  >
                    <InfoNote title={layer.name} label={t('panel.about', { name: layer.name })}>
                      <p>{t(`layerAbout.${layerId}`)}</p>
                      {layer.disabledReason && <p>{layer.disabledReason}</p>}
                      <SourceNote sources={layerSources(catalog, layer.id)} />
                    </InfoNote>
                  </CheckRow>
                );
              })}
            </div>
          </div>
        );
      })}
      <hr className={HAIRLINE} />
      <div className="flex min-h-7 items-center gap-2">
        <label htmlFor={`${id}-opacity`} className="shrink-0 text-ink-muted">{t('opacity.label')}</label>
        <input
          id={`${id}-opacity`}
          type="range"
          min="0.3"
          max="1"
          step="0.05"
          value={opacity}
          aria-valuetext={`${Math.round(opacity * 100)}%`}
          onChange={(e) => onOpacityChange(parseFloat(e.target.value))}
          // The site's own slider rule leaves the track clear in Chrome, so the panel draws it.
          style={{
            backgroundImage: `linear-gradient(to right, rgb(var(--terra)) ${opacityPct}%, rgb(var(--line-strong)) ${opacityPct}%)`,
            backgroundClip: 'content-box',
          }}
          className="!h-6 w-full min-w-0 cursor-pointer py-[10px] [&::-webkit-slider-thumb]:!m-0 [&::-webkit-slider-thumb]:!h-4 [&::-webkit-slider-thumb]:!w-4 [&::-webkit-slider-thumb]:!bg-terra-800 [@media(pointer:coarse)]:!h-11 [@media(pointer:coarse)]:py-5"
        />
      </div>
    </>
  );
}
