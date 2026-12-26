'use client';

/**
 * The Potencial tab: the total of what the CP2B map of São Paulo and Minas
 * Gerais paints, then the buttons that choose it: the metric, the origin and
 * its residues, the scenario, the drawing and the colours. In Brasil, where that
 * map does not exist, one sentence and the way to São Paulo.
 */
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Beef, Building2, ChevronDown, Cylinder, Flame, Layers, Sprout, Wheat, Zap, type LucideIcon } from 'lucide-react';
import type { BiomassType, ResidueType, VisualizationMode } from '@/types/map';
import type { DisplayMetric } from '@/types/geospatial';
import { MAP_SCENARIOS, type MapScenarioKey } from '@/data/scenarioFactors';
import { useFormat } from '@/hooks/useFormat';
import { useMetricText } from '@/hooks/useMetricText';
import { DISPLAY_METRICS, getMetricSpec } from '@/lib/mapMetrics';
import type { PaintedTotal } from '@/lib/paintedTotal';
import { RESIDUE_META } from '@/lib/residueMeta';
import MapColourRows from './MapColourRows';
import { ChoiceButtons, Section } from './panelParts';

type Sector = 'agricultural' | 'livestock' | 'urban';
const SECTORS: readonly Sector[] = ['agricultural', 'livestock', 'urban'];
const NONE: ReadonlySet<ResidueType> = new Set();
const METRIC_ICONS: Record<DisplayMetric, LucideIcon> = {
  biomass_tons: Sprout, biogas_m3: Cylinder, methane_m3: Flame, biomethane_m3: Flame, bioenergy_mwh: Zap, ch4_per_capita: Flame,
};
/** The four origins, as Municípios marks them too. */
export const ORIGIN_ICONS: Record<BiomassType, LucideIcon> = { total: Layers, agricultural: Wheat, livestock: Beef, urban: Building2 };
/** An icon inside a button. */
export const buttonIcon = (Icon: LucideIcon) => <Icon className="h-[18px] w-[18px] shrink-0 text-terra-600" strokeWidth={1.7} aria-hidden="true" />;
/** A quiet button of the panel, for the one way on it offers. */
export const PANEL_BUTTON =
  'mt-2 inline-flex min-h-8 items-center justify-center rounded-[7px] border border-gray-300 px-3 font-semibold text-ink hover:bg-paper-sunken focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11';
export const PANEL_LINK =
  'min-h-6 font-semibold text-terra-800 underline underline-offset-2 hover:text-ink focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11';

/** What paints the map in place of the potential, and the way back to it. */
export interface Painting {
  what: string;
  onBack: () => void;
}

export interface PotentialPanelProps {
  displayMetric?: DisplayMetric;
  onDisplayMetricChange?: (metric: DisplayMetric) => void;
  biomassType: BiomassType;
  onBiomassTypeChange: (type: BiomassType) => void;
  selectedResidues: ResidueType[];
  onResiduesChange: (residues: ResidueType[]) => void;
  scenario: MapScenarioKey;
  onScenarioChange?: (scenario: MapScenarioKey) => void;
  visualizationMode: VisualizationMode;
  onVisualizationModeChange: (mode: VisualizationMode) => void;
  daltonic?: boolean;
  onToggleDaltonic?: () => void;
  enabledCategories: readonly Sector[];
  /** Residues the state has no data for: listed, off. */
  unavailableResidues?: ReadonlySet<ResidueType>;
  /** Residues without a value of the metric on show: listed, off. */
  residuesWithoutMetric?: ReadonlySet<ResidueType>;
  scopeUf: 'SP' | 'MG';
  /** The state's name ("Minas Gerais"). */
  place?: string;
  /** The sum of what is painted; absent while the data loads. */
  total?: PaintedTotal;
  totalMunicipalities: number;
  /** Non-SP municipalities currently drawn as beta context (0 when hidden). */
  betaMunicipalityCount?: number;
  painting?: Painting;
  /** Brasil: goes to São Paulo. Its presence is what makes the tab one sentence. */
  onJump?: () => void;
  /** A place without a calculation: what to say in place of it (NotCalculated). */
  pending?: ReactNode;
}

/** A rate per person has no sum. */
type SummedMetric = Exclude<DisplayMetric, 'ch4_per_capita'>;

function Total({ total, metric, of, place, totalMunicipalities, betaMunicipalityCount }: {
  total: PaintedTotal;
  metric: SummedMetric;
  /** The residue or origin it is of. */
  of?: string;
  place: string;
  totalMunicipalities: number;
  betaMunicipalityCount: number;
}) {
  const t = useTranslations('Map');
  const format = useFormat();
  const metricText = useMetricText();
  return (
    <div data-testid="potential-total" aria-live="polite" className="mb-4">
      {total.value === null ? (
        <p>{t('panel.total_none', { metric: metricText(metric).label, state: place })}</p>
      ) : (
        <>
          <p className="text-2xl font-semibold leading-7 tabular-nums text-ink">{format.compact(total.value)}</p>
          <p className="text-ink-muted">{[t(`panel.total.${metric}`), of].filter(Boolean).join(', ')}</p>
          {total.counted < totalMunicipalities && (
            <p className="text-xs text-ink-muted">
              {t('panel.total_from', { count: format.number(total.counted), total: format.number(totalMunicipalities) })}
            </p>
          )}
        </>
      )}
      {betaMunicipalityCount > 0 && <p className="text-xs text-ink-muted">{t('stat_strip.mg_beta', { count: format.number(betaMunicipalityCount) })}</p>}
    </div>
  );
}

export default function PotentialPanel({
  displayMetric = 'biomass_tons', onDisplayMetricChange, biomassType, onBiomassTypeChange,
  selectedResidues, onResiduesChange, scenario, onScenarioChange, visualizationMode, onVisualizationModeChange,
  daltonic = false, onToggleDaltonic, enabledCategories, unavailableResidues = NONE,
  residuesWithoutMetric = NONE, scopeUf, place = scopeUf, total, totalMunicipalities, betaMunicipalityCount = 0, painting, onJump, pending,
}: PotentialPanelProps) {
  const t = useTranslations('Map');
  const metricText = useMetricText();
  const [listOpen, setListOpen] = useState(false);

  if (pending || onJump) {
    return (
      <>
        {pending ?? (
          <>
            <p>{t('panel.potential_brazil')}</p>
            <button type="button" onClick={onJump} className={PANEL_BUTTON}>{t('panel.see_sp')}</button>
          </>
        )}
        <div className="mt-4"><MapColourRows daltonic={daltonic} onToggleDaltonic={onToggleDaltonic} /></div>
      </>
    );
  }

  const metricName = metricText(displayMetric).label;
  const usable = (r: (typeof RESIDUE_META)[number]) => enabledCategories.includes(r.category) && !unavailableResidues.has(r.value);
  const why = (r: (typeof RESIDUE_META)[number]) =>
    !usable(r) ? t('panel.no_data_in', { uf: scopeUf })
      : residuesWithoutMetric.has(r.value) ? t('panel.no_metric', { metric: metricName })
        : undefined;
  const sector = biomassType === 'total' ? null : biomassType;
  const ofSector = RESIDUE_META.filter((r) => r.category === sector && usable(r)).map((r) => r.value);
  // A sector is held as the list of its residues; an old link can name the sector alone.
  const picked = sector && selectedResidues.length === 0 ? ofSector : selectedResidues;
  const wholeSector = sector !== null && picked.length === ofSector.length && ofSector.every((r) => picked.includes(r));
  const listed = RESIDUE_META.filter((r) => sector === null || r.category === sector || picked.includes(r.value));
  const toggleResidue = (r: ResidueType) => {
    const next = picked.includes(r) ? picked.filter((x) => x !== r) : [...picked, r];
    // With none marked the map paints every origin, which is not what the chosen origin says.
    if (sector && next.length === 0) return;
    onResiduesChange(next);
  };
  const pickedCount = t('panel.residues_picked', { count: picked.length });
  const totalOf = picked.length === 1 ? t(`residues.${picked[0]}`)
    : wholeSector && sector ? t(`categories.${sector}`)
      : picked.length > 0 ? pickedCount : undefined;
  const metrics = DISPLAY_METRICS.includes(displayMetric) ? DISPLAY_METRICS : [...DISPLAY_METRICS, displayMetric];
  const chips = (
    <ChoiceButtons<ResidueType>
      look="chips"
      label={t('panel.residue')}
      value={picked}
      onChange={toggleResidue}
      options={listed.map((r) => ({ value: r.value, label: t(`residues.${r.value}`), off: why(r) }))}
    />
  );

  return (
    <>
      {painting ? (
        <div className="mb-4 rounded-[10px] bg-paper-sunken px-3 py-2">
          <p>{t('panel.painting', { what: painting.what })}</p>
          <button type="button" onClick={painting.onBack} className={PANEL_LINK}>{t('panel.back_to_potential')}</button>
        </div>
      ) : total && displayMetric !== 'ch4_per_capita' && (
        <Total
          total={total}
          metric={displayMetric}
          of={totalOf}
          place={place}
          totalMunicipalities={totalMunicipalities}
          betaMunicipalityCount={betaMunicipalityCount}
        />
      )}
      {onDisplayMetricChange && (
        <Section title={t('panel.show')} tour="map-metric">
          <ChoiceButtons
            label={t('panel.show')}
            value={displayMetric}
            onChange={onDisplayMetricChange}
            options={metrics.map((m) => ({ value: m, label: metricText(m).label, icon: buttonIcon(METRIC_ICONS[m]) }))}
          />
        </Section>
      )}
      <Section title={t('panel.origin')}>
        <ChoiceButtons<BiomassType>
          label={t('panel.origin')}
          value={biomassType}
          onChange={onBiomassTypeChange}
          options={(['total', ...SECTORS] as const).map((s) => ({
            value: s,
            label: s === 'total' ? t('panel.all_origins') : t(`categories.${s}`),
            icon: buttonIcon(ORIGIN_ICONS[s]),
            off: s === 'total' || enabledCategories.includes(s) ? undefined : t('panel.no_data_in', { uf: scopeUf }),
          }))}
        />
        {sector ? <div className="mt-2">{chips}</div> : (
          <>
            <button
              type="button"
              aria-expanded={listOpen}
              onClick={() => setListOpen(!listOpen)}
              className={`${PANEL_LINK} mt-1.5 inline-flex items-center gap-1 no-underline hover:underline`}
            >
              {listOpen ? t('panel.close_residues') : picked.length > 0 ? pickedCount : t('panel.pick_residues')}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${listOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {listOpen && (
              <div className="mt-1.5">
                {chips}
                {picked.length > 0
                  ? <button type="button" onClick={() => onResiduesChange([])} className={`mt-1.5 ${PANEL_LINK}`}>{t('residueFilter.clearFilters')}</button>
                  : <p className="mt-1.5 text-xs text-ink-muted">{t('panel.residues_none')}</p>}
              </div>
            )}
          </>
        )}
      </Section>
      {onScenarioChange && (
        <Section title={t('scenario_label')} tour="map-scenario">
          <ChoiceButtons
            look="joined"
            label={t('scenario_label')}
            value={scenario}
            onChange={onScenarioChange}
            options={MAP_SCENARIOS.map(({ key }) => ({
              value: key,
              label: t(`scenario_${key}`),
              title: key === 'fronteira' || key === 'real' || key === 'ideal' ? t(`scenario_${key}_tip`) : undefined,
            }))}
          />
          {displayMetric === 'biomass_tons' && <p className="mt-1 text-xs text-ink-muted">{t('panel.biomass_same')}</p>}
        </Section>
      )}
      <Section title={t('panel.drawing')} tour="map-viz">
        <ChoiceButtons<VisualizationMode>
          look="joined"
          label={t('panel.drawing')}
          value={visualizationMode}
          onChange={onVisualizationModeChange}
          options={[
            { value: 'choropleth', label: t('panel.viz_colors') },
            { value: 'dots', label: t('vizModes.dots') },
            { value: 'symbols', label: t('vizModes.symbols') },
          ]}
        />
      </Section>
      <MapColourRows
        daltonic={daltonic}
        onToggleDaltonic={onToggleDaltonic}
        own={{ label: t('panel.scale_metric', { metric: metricName }), ramp: getMetricSpec(displayMetric).ramp }}
      />
    </>
  );
}
