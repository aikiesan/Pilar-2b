'use client';

/**
 * The Fontes tab: every source of the registry (/api/v1/sources) the map can
 * show, what is on the map now first, each row opening its whole citation in
 * the panel's note. Nothing here writes a citation: a source the registry does
 * not have goes by the name the map's own answer gives it, and a date it does
 * not have is left out.
 *
 * The Monitor's years come from the map's answer, not from the registry, which
 * dates one release of a source while the Monitor serves several.
 */
import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';
import { Link } from '@/navigation';
import { useDataSources } from '@/hooks/useDataSources';
import { LAND_COVER_SOURCE } from '@/lib/landCover';
import { layerSources, sourceDateLabel, type DataSource } from '@/lib/dataSources';
import { InfoNote } from './panelParts';
import { PANEL_LINK } from './PotentialPanel';
import SourceNote from './SourceNote';

/** The choropleth's own layer in the registry. */
const POTENTIAL_LAYER = 'municipalities';
const MONITOR_KEYS = ['ibge_pam', 'ibge_ppm', 'snis'] as const;

const ROW =
  'flex min-h-6 w-full items-center gap-2 text-left hover:text-terra-800 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11';

/** What the Monitor paints now: its key in the registry, or its own name when the registry has none. */
export type MonitorSource = { key: string; year: number | null } | { key: null; label: string; year: number | null };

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

  /** Two entries can share a short name (MapBiomas 10.1): then the rest of the title tells them apart. */
  const shorts = Object.values(catalog?.sources ?? {}).map((s) => s.short);
  const beside = (s: DataSource) =>
    shorts.filter((short) => short === s.short).length > 1 && s.title.startsWith(`${s.short}, `) ? s.title.slice(s.short.length + 2) : s.publisher;

  const row = (source: DataSource) => {
    const detail = beside(source);
    const ofMonitor = (MONITOR_KEYS as readonly string[]).includes(source.key);
    const year = ofMonitor
      ? source.key === monitorOn?.key && monitorOn.year !== null ? t('year_on_map', { year: monitorOn.year }) : null
      : source.date && sourceDateLabel(source.date, format);
    return (
      <li key={source.key}>
        <InfoNote
          title={source.short}
          label={[source.short, detail, year].filter(Boolean).join(', ')}
          className={ROW}
          trigger={
            <>
              <span className="min-w-0 flex-1 truncate">
                {source.short}
                {detail && <span className="text-ink-muted"> · {detail}</span>}
              </span>
              {year && <span className="shrink-0 text-[11px] tabular-nums text-ink-muted">{year}</span>}
              <ChevronRight className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden="true" />
            </>
          }
        >
          <SourceNote sources={[ofMonitor ? { ...source, date: null } : source]} />
        </InfoNote>
      </li>
    );
  };
  // The satellite areas (bbp) and planted forest are both MapBiomas Collection 11. The registry's
  // land-use entry is Collection 10, so this one goes by its name until the registry has it.
  const landCover = monitorOn?.key !== null && <li key="land-cover" className="flex min-h-6 items-center">{LAND_COVER_SOURCE}</li>;
  const truck = tm('mapTools.items.truck.name');
  const truckRow = (
    <li key="truck">
      <InfoNote
        title={truck}
        label={truck}
        className={ROW}
        trigger={
          <>
            <span className="min-w-0 flex-1 truncate">{truck}</span>
            <ChevronRight className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden="true" />
          </>
        }
      >
        <p className="text-ink-muted">{tm('truck.source')}</p>
      </InfoNote>
    </li>
  );
  const unlisted = monitorOn?.key === null && (
    <li key="unlisted" className="flex min-h-6 items-center gap-2">
      <span className="min-w-0 flex-1 truncate" title={monitorOn.label}>{monitorOn.label}</span>
      {monitorOn.year !== null && <span className="shrink-0 text-[11px] tabular-nums text-ink-muted">{t('year_on_map', { year: monitorOn.year })}</span>}
    </li>
  );
  const group = (label: string, rows: ReactNode[]) => {
    const drawn = rows.filter(Boolean);
    return drawn.length > 0 && (
      <div className="mt-2 first:mt-0">
        <p className="mb-0.5 text-ink-muted" aria-hidden="true">{label}</p>
        <ul role="list" aria-label={label}>{drawn}</ul>
      </div>
    );
  };

  return (
    <>
      {!catalog && <p className="text-ink-muted">{t('sources_failed')}</p>}
      {group(t('on_map_now'), [...now.map(row), unlisted, truckOn && truckRow])}
      {group(tm('panels.potential'), rest(potential).map(row))}
      {group(tm('panels.monitor'), [...rest(monitor).map(row), landCover])}
      {group(tm('panels.layers'), [...rest(ofLayers(layerIds)).map(row), !truckOn && truckRow])}
      <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <Link href="/data" className={PANEL_LINK}>{t('data_page')}</Link>
        {children}
      </div>
    </>
  );
}
