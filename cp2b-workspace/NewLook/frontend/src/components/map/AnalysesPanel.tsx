'use client';

/**
 * The Análises tab: one large row per tool, its icon, its name (the one its
 * window goes by) and one short sentence, in two groups. The first waits for a
 * click on a municipality, or recolours them by their residue mix; the second
 * paints a ready answer (Cruzar, with the question chosen). The series, the
 * ranking and the plant have tabs of their own.
 *
 * It decides nothing about access: a tool opens for everyone and its window
 * says what is needed (useMapToolAccess); the residue-mix colours keep their
 * own rule (useBetaAccess). In Brasil what reads the SP and MG collection is
 * off, one click from São Paulo.
 */
import { useId, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  Blend, Combine, CopyCheck, GitCompare, MapPin, MapPinOff, Radius, Scale, SquaresIntersect, TrendingDown, Truck,
  type LucideIcon,
} from 'lucide-react';
import { useBetaAccess } from '@/lib/betaAccess';
import { builtInView, type AnalysisView, type MapAnalysisRef } from '@/lib/analysisRegistry';
import { ANALYSIS_IDS, type AnalysisId } from '@/lib/mapAnalyses';
import type { MapToolId } from '@/lib/mapTools';
import type { ColorMode } from '@/types/geospatial';
import { buildColorModeOptions } from './ColorModeSelector';
import { InfoNote, RadioRows, RowButton, RowFace, rowClass, type Hue } from './panelParts';
import { PANEL_LINK } from './PotentialPanel';

/** The click tools in the order of the panel, with their marks. Cruzar closes the ready questions. */
const CLICK_TOOLS: readonly { id: Exclude<MapToolId, 'cross'>; icon: LucideIcon; hue: Hue }[] = [
  { id: 'land', icon: Radius, hue: 'lime' },
  { id: 'compare', icon: GitCompare, hue: 'orange' },
  { id: 'similar', icon: CopyCheck, hue: 'green' },
  { id: 'truck', icon: Truck, hue: 'yellow' },
  { id: 'gather', icon: Combine, hue: 'teal' },
];
const QUESTIONS: Record<AnalysisId, { icon: LucideIcon; hue: Hue }> = {
  lacuna: { icon: MapPinOff, hue: 'blue' },
  siting: { icon: MapPin, hue: 'green' },
  codigestao: { icon: Blend, hue: 'brown' },
  coleta: { icon: TrendingDown, hue: 'lime' },
};
const CROSS = { icon: SquaresIntersect, hue: 'purple' } as const;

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
    <section className="mt-4 first:mt-0">
      <h3 className="mb-1.5 font-semibold">{label}</h3>
      <ul role="list" aria-label={label} className="space-y-1.5">{children}</ul>
    </section>
  );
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

  const id = useId();

  const tool = (key: string, look: { icon: LucideIcon; hue: Hue }, label: string, about: string, on: boolean, onClick: () => void) => (
    <li key={key}><RowButton {...look} label={label} about={about} pressed={on} disabled={off} onClick={onClick} /></li>
  );
  const question = (view: AnalysisView, look: { icon: LucideIcon; hue: Hue }, about: string) => {
    const on = activeQuestion === view.ref;
    return tool(view.ref, look, view.title, about, on, () => (on && crossing ? onTool(null) : onQuestion(view.ref)));
  };
  const mix = t('mix');
  const mixRow = <RowFace id={id} icon={Scale} hue="grey" label={mix} about={t('analysis_about.mix')} />;

  return (
    <div data-tour="map-tools">
      {off && onJump && (
        <p className="mb-3 text-ink-muted">
          {t(elsewhere ? 'analyses_elsewhere' : 'analyses_brazil')}{' '}
          <button type="button" onClick={onJump} className={PANEL_LINK}>{t('see_sp')}</button>
        </p>
      )}
      <Group label={t('analysis_groups.click')}>
        {CLICK_TOOLS.filter((c) => tools.includes(c.id)).map(({ id: key, ...look }) =>
          tool(key, look, tm(`mapTools.items.${key}.name`), t(`analysis_about.${key}`), activeTool === key, () => onTool(activeTool === key ? null : key)),
        )}
        <li>
          {signedIn && uf ? (
            <InfoNote title={mix} label={mix} trigger={mixRow} describedBy={`${id}-about`} className={rowClass(colorMode !== 'biogas')}>
              <RadioRows<ColorMode> label={mix} value={colorMode} options={buildColorModeOptions(t('mix_none'), tm, uf)} onChange={onColorMode} />
            </InfoNote>
          ) : (
            <RowButton icon={Scale} hue="grey" label={mix} about={t('analysis_about.mix')} note={uf && t('sign_in_to_see')} disabled />
          )}
        </li>
      </Group>
      {tools.includes('cross') && (
        <Group label={t('analysis_groups.ready')}>
          {ANALYSIS_IDS.map((key) => question(builtInView(key, ta), QUESTIONS[key], t(`analysis_about.${key}`)))}
          {registry.map((view) => question(view, CROSS, view.question))}
          {tool('cross', CROSS, tm('mapTools.items.cross.name'), t('analysis_about.cross'), crossing && activeQuestion === null, () => {
            if (crossing && activeQuestion === null) onTool(null);
            else onQuestion(null);
          })}
        </Group>
      )}
    </div>
  );
}
