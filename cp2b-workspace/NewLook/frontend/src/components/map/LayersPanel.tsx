'use client';

/**
 * The Camadas tab: the basemap as three pictures, then four groups of layers as
 * large rows, each saying how many it has or how many are on. The open group's
 * layers come under them: the symbol the map draws, the name, the count in the
 * scope, a switch and an (i), what the layer is and where it comes from, in the
 * small note beside the panel. The opacity closes the tab.
 */
import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Cylinder, Factory, MapPinned, UtilityPole, type LucideIcon } from 'lucide-react';
import { MIN_MAP_OPACITY } from '@/lib/mapOpacity';
import { BASEMAP_ORDER, type BasemapId } from '@/data/basemaps';
import { useDataSources } from '@/hooks/useDataSources';
import { useFormat } from '@/hooks/useFormat';
import { useLayerCounts, type LayerScope } from '@/hooks/useLayerCounts';
import { layerSources } from '@/lib/dataSources';
import { MG_BETA_LAYER_ID } from '@/lib/mapScope';
import type { Messages } from '@/types/i18n';
import LayerSymbol from './LayerSymbol';
import SourceNote from './SourceNote';
import { InfoNote, RowButton, Section, SwitchRow, choiceLook, type Hue } from './panelParts';

type LayerId = keyof Messages['Map']['layerNames'];
type GroupKey = keyof Messages['Map']['layerGroups'];

export const LAYER_GROUPS: readonly { key: GroupKey; icon: LucideIcon; hue: Hue; ids: readonly LayerId[] }[] = [
  { key: 'plants', icon: Factory, hue: 'green', ids: ['biogas_plant', 'ethanol_plant', 'biomass_thermal_plant', 'biodiesel_plant', 'slaughterhouse'] },
  {
    key: 'gas',
    icon: Cylinder,
    hue: 'orange',
    ids: ['gas_pipeline_transport', 'gas_pipeline_distribution', 'gas_pipeline_outflow', 'gas_delivery_point', 'compression_station', 'gas_processing_unit'],
  },
  { key: 'energy', icon: UtilityPole, hue: 'yellow', ids: ['substation', 'transmission_line', 'etes', 'highway_federal', 'highway_state', 'railways'] },
  {
    key: 'territory',
    icon: MapPinned,
    hue: 'blue',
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

function BasemapPictures({ label, value, onChange }: { label: string; value: BasemapId; onChange: (id: BasemapId) => void }) {
  const t = useTranslations('Map.basemaps');
  const name = useId();
  return (
    <div data-tour="map-basemap" role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
      {BASEMAP_ORDER.map((id) => (
        <label key={id} className={`cursor-pointer overflow-hidden rounded-[10px] border text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-terra-600 ${choiceLook(id === value)}`}>
          <input type="radio" name={name} checked={id === value} onChange={() => onChange(id)} className="sr-only" />
          <span
            aria-hidden="true"
            style={{ backgroundImage: THUMB[id] }}
            className="block h-[46px]"
          />
          <span className="block pb-[5px] pt-1">{t(id)}</span>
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
  const [opened, setOpened] = useState<GroupKey | null>('plants');
  const inSight = LAYER_GROUPS.find((g) => g.key === opened)?.ids ?? [];
  const { counts, missing } = useLayerCounts(scope, inSight, inView);

  const why = (layer: PanelLayer): string | undefined => {
    if (layer.disabledReason !== undefined) return TWO_STATES.has(layer.id) ? t('panel.only_sp_mg') : t('panel.only_sp');
    // A layer already on (an analysis brought it) can always be turned off.
    return missing.has(layer.id) && !layer.visible ? t('panel.no_data') : undefined;
  };

  const opacityPct = (((opacity - MIN_MAP_OPACITY) / (1 - MIN_MAP_OPACITY)) * 100).toFixed(1);

  const groups = LAYER_GROUPS.map((g) => ({ ...g, items: g.ids.flatMap((layerId) => layers.find((l) => l.id === layerId) ?? []) }))
    .filter((g) => g.items.length > 0);
  const open = groups.find((g) => g.key === opened);

  return (
    <>
      <Section title={t('panel.basemap')}>
        <BasemapPictures label={t('panel.basemap')} value={basemap} onChange={onBasemapChange} />
      </Section>
      <Section title={t('panel.put_on_map')}>
        <div className="space-y-1.5">
          {groups.map(({ key, icon, hue, items }) => {
            const on = items.filter((l) => l.visible).length;
            return (
              <RowButton
                key={key}
                icon={icon}
                hue={hue}
                label={t(`layerGroups.${key}`)}
                aside={on > 0 ? t('panel.on_count', { on }) : items.length}
                expanded={opened === key}
                controls={opened === key ? `${id}-layers` : undefined}
                onClick={() => setOpened(opened === key ? null : key)}
              />
            );
          })}
        </div>
        {open && (
          <div id={`${id}-layers`} role="group" aria-label={t(`layerGroups.${open.key}`)} className="mt-2">
            {open.items.map((layer) => {
              const count = counts[layer.id];
              return (
                <SwitchRow
                  key={layer.id}
                  label={layer.name}
                  symbol={<LayerSymbol id={layer.id} />}
                  on={layer.visible}
                  off={why(layer)}
                  count={count === undefined ? undefined : format.number(count)}
                  onToggle={() => onLayerToggle(layer.id, !layer.visible)}
                >
                  <InfoNote title={layer.name} label={t('panel.about', { name: layer.name })}>
                    <p>{t(`layerAbout.${layer.id as LayerId}`)}</p>
                    {layer.disabledReason && <p>{layer.disabledReason}</p>}
                    <SourceNote sources={layerSources(catalog, layer.id)} />
                  </InfoNote>
                </SwitchRow>
              );
            })}
          </div>
        )}
      </Section>
      <div className="mt-4">
        <label htmlFor={`${id}-opacity`} className="font-semibold">{t('opacity.label')}</label>
        <input
          id={`${id}-opacity`}
          type="range"
          min={MIN_MAP_OPACITY}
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
