'use client';

/**
 * The Fontes tab: every source of the registry (/api/v1/sources) the map can
 * show, what is on the map now first. A row says what the data is, then who
 * publishes it and the date, and opens the whole citation in the panel's note. Nothing here writes a citation: a source the registry does
 * not have goes by the name the map's own answer gives it, and a date it does
 * not have is left out.
 *
 * The Monitor's years come from the map's answer, not from the registry, which
 * dates one release of a source while the Monitor serves several.
 */
import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  Beef, ChevronRight, Droplets, Factory, Leaf, Map as MapIcon, MapPinned, Milestone, Satellite, Trash2, Truck, Users, Wheat, type LucideIcon,
} from 'lucide-react';
import { Link } from '@/navigation';
import { useDataSources } from '@/hooks/useDataSources';
import { LAND_COVER_SOURCE } from '@/lib/landCover';
import { layerSources, sourceDateLabel, type DataSource } from '@/lib/dataSources';
import type { Messages } from '@/types/i18n';
import { IconTile, InfoNote, type Hue } from './panelParts';
import { PANEL_BUTTON } from './PotentialPanel';
import SourceNote from './SourceNote';

/** The choropleth's own layer in the registry. */
const POTENTIAL_LAYER = 'municipalities';
const MONITOR_KEYS = ['ibge_pam', 'ibge_ppm', 'snis'] as const;

const ROW =
  'flex min-h-[46px] w-full items-center gap-2.5 py-1 text-left hover:bg-paper-sunken focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11';

type SourceName = keyof Messages['Map']['panel']['source_names'];
/** What the data is, by its key; a source not here goes by the registry's own name. */
const LOOKS: Record<SourceName, { icon: LucideIcon; hue: Hue }> = {
  cp2b_v51: { icon: Leaf, hue: 'green' },
  ibge_malha_municipal: { icon: MapIcon, hue: 'grey' },
  ibge_pam: { icon: Wheat, hue: 'lime' },
  ibge_ppm: { icon: Beef, hue: 'brown' },
  snis: { icon: Trash2, hue: 'blue' },
  ibge_censo_2022: { icon: Users, hue: 'grey' },
  ibge_regioes_intermediarias: { icon: MapIcon, hue: 'grey' },
  mapbiomas_uso: { icon: Satellite, hue: 'lime' },
  mapbiomas_infraestrutura: { icon: Factory, hue: 'orange' },
  mapbiomas_territorios: { icon: MapPinned, hue: 'blue' },
  sp_etes: { icon: Droplets, hue: 'teal' },
  sp_rodovias_estaduais: { icon: Milestone, hue: 'grey' },
  land_cover: { icon: Satellite, hue: 'lime' },
  truck: { icon: Truck, hue: 'yellow' },
};
const isNamed = (key: string): key is SourceName => key in LOOKS;

function Face({ look, name, detail, opens = false }: { look?: { icon: LucideIcon; hue: Hue }; name: string; detail?: string; opens?: boolean }) {
  return (
    <>
      <IconTile {...(look ?? { icon: Leaf, hue: 'grey' })} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight">{name}</span>
        {detail && <span className="block text-xs leading-4 text-ink-muted">{detail}</span>}
      </span>
      {opens && <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />}
    </>
  );
}

/** What the Monitor paints now: its key in the registry, or its own name when the registry has none. */
export type MonitorSource = { key: string; year: number | null; /** The one it is divided into, by its name. */ alongside?: string } | { key: null; label: string; year: number | null };

export interface SourcesPanelProps {
  /** The layers the scope can show. */
  layerIds: readonly string[];
  visibleLayerIds: readonly string[];
  /** The map paints the biogas potential. */
  potentialOn: boolean;
  monitorOn: MonitorSource | null;
  truckOn: boolean;
  /** Beside the link to the data page (copy link). */
  children?: ReactNode;
}

export default function SourcesPanel({ layerIds, visibleLayerIds, potentialOn, monitorOn, truckOn, children }: SourcesPanelProps) {
  const t = useTranslations('Map.panel');
  const tm = useTranslations('Map');
  const format = useFormatter();
  const catalog = useDataSources();

  const unique = (sources: DataSource[]) => [...new Map(sources.map((s) => [s.key, s])).values()];
  const ofLayers = (ids: readonly string[]) => unique(ids.filter((id) => id !== POTENTIAL_LAYER).flatMap((id) => layerSources(catalog, id)));
  const potential = layerSources(catalog, POTENTIAL_LAYER);
  const monitor = MONITOR_KEYS.map((k) => catalog?.sources[k]).filter((s): s is DataSource => s !== undefined);
  const painted = monitor.filter((s) => s.key === monitorOn?.key);

  const now = unique([...(potentialOn ? potential : []), ...painted, ...ofLayers(visibleLayerIds)]);
  const shown = new Set(now.map((s) => s.key));
  const rest = (sources: DataSource[]) => {
    const left = sources.filter((s) => !shown.has(s.key));
    left.forEach((s) => shown.add(s.key));
    return left;
  };

  const row = (source: DataSource) => {
    const ofMonitor = (MONITOR_KEYS as readonly string[]).includes(source.key);
    const year = ofMonitor
      ? source.key === monitorOn?.key && monitorOn.year !== null ? t('year_on_map', { year: monitorOn.year }) : null
      : source.date && sourceDateLabel(source.date, format);
    const named = isNamed(source.key);
    // The short name often has the publisher and the year already: neither is said twice.
    const detail = [named ? source.short : null, source.publisher, year]
      .filter((part, i): part is string => Boolean(part) && (i === 0 || !source.short.includes(part as string)))
      .join(', ');
    const name = named ? t(`source_names.${source.key as SourceName}`) : source.short;
    return (
      <li key={source.key} className="border-b border-line">
        <InfoNote
          title={source.short}
          label={[name, detail].filter(Boolean).join(', ')}
          className={ROW}
          trigger={<Face look={named ? LOOKS[source.key as SourceName] : undefined} name={name} detail={detail} opens />}
        >
          <SourceNote sources={[ofMonitor ? { ...source, date: null } : source]} />
        </InfoNote>
      </li>
    );
  };
  const plain = 'flex min-h-[46px] items-center gap-2.5 border-b py-1 border-line';
  // The satellite areas (bbp) and planted forest are both MapBiomas Collection 11. The registry's
  // land-use entry is Collection 10, so this one goes by its name until the registry has it.
  const unlistedName = monitorOn?.key === null ? monitorOn.label : monitorOn?.alongside;
  const landCover = !unlistedName && (
    <li key="land-cover" className={plain}><Face look={LOOKS.land_cover} name={t('source_names.land_cover')} detail={LAND_COVER_SOURCE} /></li>
  );
  const truckRow = (
    <li key="truck" className="border-b border-line">
      <InfoNote title={tm('mapTools.items.truck.name')} label={t('source_names.truck')} className={ROW} trigger={<Face look={LOOKS.truck} name={t('source_names.truck')} opens />}>
        <p className="text-ink-muted">{tm('truck.source')}</p>
      </InfoNote>
    </li>
  );
  const unlisted = monitorOn && unlistedName && (
    <li key="unlisted" className={plain}>
      <Face
        look={LOOKS.land_cover}
        name={t('source_names.land_cover')}
        detail={[unlistedName, monitorOn.year !== null && t('year_on_map', { year: monitorOn.year })].filter(Boolean).join(', ')}
      />
    </li>
  );
  const group = (label: string, rows: ReactNode[]) => {
    const drawn = rows.filter(Boolean);
    return drawn.length > 0 && (
      <section className="mt-4 first:mt-0">
        <h3 className="font-semibold">{label}</h3>
        <ul role="list" aria-label={label}>{drawn}</ul>
      </section>
    );
  };

  return (
    <>
      {!catalog && <p className="mb-3 text-ink-muted">{t('sources_failed')}</p>}
      {group(t('on_map_now'), [...now.map(row), unlisted, truckOn && truckRow])}
      {group(t('in_potential'), rest(potential).map(row))}
      {group(t('in_monitor'), [...rest(monitor).map(row), landCover])}
      {group(t('in_layers'), [...rest(ofLayers(layerIds)).map(row), !truckOn && truckRow])}
      <div className="mt-1.5 flex flex-wrap gap-x-2 [&>*]:flex-1 [&>*]:whitespace-nowrap">
        <Link href="/data" className={PANEL_BUTTON}>{t('data_page')}</Link>
        {children}
      </div>
    </>
  );
}
