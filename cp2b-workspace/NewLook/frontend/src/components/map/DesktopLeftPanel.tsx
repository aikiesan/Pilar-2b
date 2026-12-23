'use client';

/**
 * The map's docked panel (md and up): the shell (MapDock) with one component
 * per tab, each on its own so a tab can change without the others.
 *   Potencial  the CP2B map of São Paulo and Minas Gerais (PotentialPanel);
 *   Monitor    the Biomass Monitor, in every scope (MonitorPanel);
 *   Municípios the state's ranking by biomethane (RankingPanel);
 *   Projeto    one plant and what it would collect (ProjectPanel);
 *   Camadas    the basemap and the layers (LayersPanel);
 *   Análises   the click tools and the ready questions (AnalysesPanel);
 *   Fontes     where all of it comes from (SourcesPanel), and the link to share.
 *
 * It only composes: the map hands each tab its props.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { DATA_EXPORT_ENABLED } from '@/lib/featureFlags';
import type { MapLevel } from '@/features/monitor/api/types';
import AnalysesPanel, { type AnalysesPanelProps } from './AnalysesPanel';
import LayersPanel, { type LayersPanelProps } from './LayersPanel';
import MapDock, { MAP_PANEL_TABS, type MapPanelTab } from './MapDock';
import MonitorPanel, { type MonitorPanelProps } from './MonitorPanel';
import PotentialPanel, { PANEL_LINK, type PotentialPanelProps } from './PotentialPanel';
import ProjectPanel, { type ProjectPanelProps } from './ProjectPanel';
import RankingPanel, { type RankingPanelProps } from './RankingPanel';
import SourcesPanel, { type SourcesPanelProps } from './SourcesPanel';

export interface DesktopLeftPanelProps {
  /** The scope's name ("São Paulo"). */
  place: string;
  /** What the Monitor divides the scope by. */
  level: MapLevel;
  /** Any place but SP and MG: the potential's tab is one sentence, and Brasil's levels name the Monitor's. */
  national?: boolean;
  /** A state or region without a calculation: what Potencial, Municípios and Projeto say. Absent in Brasil. */
  pending?: ReactNode;
  tab: MapPanelTab;
  onTabChange: (tab: MapPanelTab) => void;
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  potential: PotentialPanelProps;
  /** Absent while the Monitor is switched off: its tab is left out. */
  monitor?: MonitorPanelProps;
  ranking: RankingPanelProps;
  project: ProjectPanelProps;
  /** The scenario's name ("Real"). */
  scenarioLabel: string;
  layers: Omit<LayersPanelProps, 'inView'>;
  analyses: AnalysesPanelProps;
  sources: Omit<SourcesPanelProps, 'children'>;
  onOpenExport?: () => void;
  /** The guide's button, at the foot of the rail. */
  guide?: ReactNode;
}

/** The address carries every choice of the map: copying it is how a view is shared. */
function CopyLink() {
  const t = useTranslations('Map.panel');
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: nothing to undo */
    }
  };
  return (
    <button type="button" onClick={copy} aria-live="polite" className={PANEL_LINK}>
      {copied ? t('copied') : t('copy_link')}
    </button>
  );
}

export default function DesktopLeftPanel({
  place, level, national = false, pending, tab, onTabChange, folded, onFoldedChange,
  potential, monitor, ranking, project, scenarioLabel, layers, analyses, sources, onOpenExport, guide,
}: DesktopLeftPanelProps) {
  const t = useTranslations('Map');
  const byMunicipality = t('panel.place_by_municipality', { state: place });
  const layersOn = layers.layers.filter((l) => l.visible).length;

  return (
    <MapDock
      label={t('panel.title', { state: place })}
      tabs={monitor ? MAP_PANEL_TABS : MAP_PANEL_TABS.filter((item) => item !== 'monitor')}
      tab={tab}
      onTabChange={onTabChange}
      folded={folded}
      onFoldedChange={onFoldedChange}
      guide={guide}
      panels={{
        potential: {
          title: t('panels.potential'),
          subtitle: national ? undefined : byMunicipality,
          body: <PotentialPanel {...potential} pending={pending} />,
        },
        monitor: {
          title: t('monitor_bar.title'),
          subtitle: national && !pending ? t(`panel.brazil_by.${level}`) : byMunicipality,
          body: monitor && <MonitorPanel {...monitor} />,
        },
        municipalities: {
          title: t('panels.municipalities'),
          subtitle: national ? undefined : t('ranking.subtitle', { scenario: scenarioLabel }),
          body: <div data-tour="map-ranking">{pending ?? <RankingPanel {...ranking} />}</div>,
        },
        project: {
          title: t('panels.project'),
          subtitle: national ? undefined : t('project.subtitle'),
          body: <div data-tour="map-project">{pending ?? <ProjectPanel {...project} />}</div>,
        },
        layers: {
          title: t('panel.layers_title'),
          subtitle: t('panel.layers_on', { count: layersOn }),
          body: <LayersPanel {...layers} inView={tab === 'layers' && !folded} />,
        },
        analyses: {
          title: t('panels.analyses'),
          subtitle: national ? undefined : t('panel.analyses_hint'),
          body: <AnalysesPanel {...analyses} />,
        },
        sources: {
          title: t('panels.sources'),
          subtitle: t('panel.sources_hint'),
          body: (
            <SourcesPanel {...sources}>
              <CopyLink />
              {!national && DATA_EXPORT_ENABLED && onOpenExport && (
                <button type="button" onClick={onOpenExport} className={PANEL_LINK}>{t('tools.export')}</button>
              )}
            </SourcesPanel>
          ),
        },
      }}
    />
  );
}
