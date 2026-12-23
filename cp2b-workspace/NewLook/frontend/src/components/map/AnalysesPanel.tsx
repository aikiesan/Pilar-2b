'use client';

/**
 * The Análises tab: the map's analyses, one line each, in three groups. The
 * first waits for a click on a municipality; the second paints a ready answer
 * (Cruzar, with the question chosen); the third recolours the map. The series,
 * the ranking and the plant have tabs of their own.
 *
 * It decides nothing about access: a tool opens for everyone and its window
 * says what is needed (useMapToolAccess); the residue-mix colours keep their
 * own rule (useBetaAccess). In Brasil what reads the SP and MG collection is
 * off, one click from São Paulo.
 */
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  Blend, Combine, CopyCheck, GitCompare, Layers, Leaf, MapPin, MapPinOff, Radius, Scale, Truck,
  type LucideIcon,
} from 'lucide-react';
import { useBetaAccess } from '@/lib/betaAccess';
import { builtInView, type AnalysisView, type MapAnalysisRef } from '@/lib/analysisRegistry';
import { ANALYSIS_IDS, type AnalysisId } from '@/lib/mapAnalyses';
import type { MapToolId } from '@/lib/mapTools';
import type { ColorMode } from '@/types/geospatial';
import { buildColorModeOptions } from './ColorModeSelector';
import { InfoNote, RadioRows } from './panelParts';
import { PANEL_LINK } from './PotentialPanel';

/** The click tools in the order of the panel, with their marks. Cruzar closes the ready questions. */
const CLICK_TOOLS: readonly { id: Exclude<MapToolId, 'cross'>; icon: LucideIcon }[] = [
  { id: 'land', icon: Radius },
  { id: 'compare', icon: GitCompare },
  { id: 'similar', icon: CopyCheck },
  { id: 'truck', icon: Truck },
  { id: 'gather', icon: Combine },
];
const QUESTION_ICONS: Record<AnalysisId, LucideIcon> = { lacuna: MapPinOff, siting: MapPin, codigestao: Blend, coleta: Leaf };

const ROW =
  'flex min-h-[26px] w-full items-center gap-2 rounded-sm text-left hover:text-terra-800 disabled:cursor-not-allowed disabled:text-ink-muted focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11';

export interface AnalysesPanelProps {
  /** The state in view; undefined in Brasil. */
  uf?: 'SP' | 'MG';
  /** Neither Brasil nor SP and MG: another state, or a region. */
  elsewhere?: boolean;
  /** The tools on offer (lib/mapTools). */
  tools: readonly MapToolId[];
  activeTool: MapToolId | null;
  onTool: (tool: MapToolId | null) => void;
  /** The question painted on the map now. */
  activeQuestion: MapAnalysisRef | null;
  /** Open Cruzar on a question, or on none. */
  onQuestion: (ref: MapAnalysisRef | null) => void;
  /** The analyses the API serves this account. */
  registry: readonly AnalysisView[];
  colorMode: ColorMode;
  onColorMode: (mode: ColorMode) => void;
  /** Brasil: to São Paulo. */
  onJump?: () => void;
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-2 first:mt-0">
      <p className="mb-0.5 text-ink-muted" aria-hidden="true">{label}</p>
      <ul role="list" aria-label={label}>{children}</ul>
    </div>
  );
}

function Mark({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon className="h-4 w-4 shrink-0 text-terra-800" strokeWidth={1.7} aria-hidden="true" />;
}

export default function AnalysesPanel({
  uf, tools, activeTool, onTool, activeQuestion, onQuestion, registry, colorMode, onColorMode, onJump, elsewhere = false,
}: AnalysesPanelProps) {
  const t = useTranslations('Map.panel');
  const tm = useTranslations('Map');
  const ta = useTranslations('Map.analyses');
  const signedIn = useBetaAccess();
  const off = uf === undefined;
  const crossing = activeTool === 'cross';

  const button = (key: string, icon: LucideIcon, label: string, on: boolean, onClick: () => void, title?: string) => (
    <li key={key}>
      <button type="button" aria-pressed={on} disabled={off} title={title} onClick={onClick} className={`${ROW} ${on ? 'font-semibold text-terra-800' : ''}`}>
        <Mark icon={icon} />
        <span className="min-w-0 flex-1 leading-tight">{label}</span>
      </button>
    </li>
  );
  const question = (view: AnalysisView, icon: LucideIcon) => {
    const on = activeQuestion === view.ref;
    return button(view.ref, icon, view.title, on, () => (on && crossing ? onTool(null) : onQuestion(view.ref)), view.question);
  };
  const mix = t('analysis.mix');
  const mixRow = (
    <>
      <Mark icon={Scale} />
      <span className="min-w-0 flex-1 leading-tight">{mix}</span>
    </>
  );

  return (
    <div data-tour="map-tools">
      {off && onJump && (
        <p className="mb-2 text-ink-muted">
          {t(elsewhere ? 'analyses_elsewhere' : 'analyses_brazil')}{' '}
          <button type="button" onClick={onJump} className={PANEL_LINK}>{t('see_sp')}</button>
        </p>
      )}
      <Group label={t('analysis_groups.click')}>
        {CLICK_TOOLS.filter(({ id }) => tools.includes(id)).map(({ id, icon }) =>
          button(id, icon, t(`analysis.${id}`), activeTool === id, () => onTool(activeTool === id ? null : id), tm(`mapTools.items.${id}.description`)),
        )}
      </Group>
      {tools.includes('cross') && (
        <Group label={t('analysis_groups.ready')}>
          {ANALYSIS_IDS.map((id) => question(builtInView(id, ta), QUESTION_ICONS[id]))}
          {registry.map((view) => question(view, Layers))}
          {button('cross', Layers, t('analysis.cross'), crossing && activeQuestion === null, () => {
            if (crossing && activeQuestion === null) onTool(null);
            else onQuestion(null);
          }, tm('mapTools.items.cross.description'))}
        </Group>
      )}
      <Group label={t('analysis_groups.more')}>
        <li>
          {signedIn && uf ? (
            <InfoNote title={mix} label={mix} trigger={mixRow} className={`${ROW} ${colorMode !== 'biogas' ? 'font-semibold text-terra-800' : ''}`}>
              <div className="-ml-[26px]">
                <RadioRows<ColorMode> label={mix} value={colorMode} options={buildColorModeOptions(t('mix_none'), tm, uf)} onChange={onColorMode} />
              </div>
            </InfoNote>
          ) : (
            <button type="button" disabled className={ROW}>
              {mixRow}
              {uf && <span className="shrink-0 text-[11px]">{t('sign_in_to_see')}</span>}
            </button>
          )}
        </li>
      </Group>
    </div>
  );
}
