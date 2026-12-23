'use client';

/**
 * The Potencial tab: what the CP2B map of São Paulo and Minas Gerais paints.
 * One row each for the metric, the sector, the residues, the scenario and the
 * drawing. In Brasil, where that map does not exist, one sentence and the way
 * to São Paulo.
 */
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { BiomassType, ResidueType, VisualizationMode } from '@/types/map';
import type { DisplayMetric } from '@/types/geospatial';
import { MAP_SCENARIOS, isServedScenario, type MapScenarioKey } from '@/data/scenarioFactors';
import { useSummaryStatistics } from '@/hooks/useGeospatialData';
import { useFormat } from '@/hooks/useFormat';
import { useMetricText } from '@/hooks/useMetricText';
import { DISPLAY_METRICS } from '@/lib/mapMetrics';
import { RESIDUE_META } from '@/lib/residueMeta';
import MapColourRows from './MapColourRows';
import { CheckRow, HAIRLINE, InfoNote, PanelRow, TextChoice, ValueSelect } from './panelParts';

type Sector = 'agricultural' | 'livestock' | 'urban';
const SECTORS: readonly Sector[] = ['agricultural', 'livestock', 'urban'];
const NONE: ReadonlySet<ResidueType> = new Set();
/** A quiet button of the panel, for the one way on it offers. */
export const PANEL_BUTTON =
  'mt-2 inline-flex min-h-7 items-center rounded-md border border-line-strong px-3 font-semibold text-ink hover:bg-paper-sunken focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11';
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
  scopeUf: 'SP' | 'MG';
  municipalityCount: number;
  totalMunicipalities: number;
  /** Non-SP municipalities currently drawn as beta context (0 when hidden). */
  betaMunicipalityCount?: number;
  painting?: Painting;
  /** Brasil: goes to São Paulo. Its presence is what makes the tab one sentence. */
  onJump?: () => void;
  /** A place without a calculation: what to say in place of it (NotCalculated). */
  pending?: ReactNode;
}

/**
 * Every number here is of the state in view. The headline follows the scenario
 * (CP2b N4 Real, N3 Ideal); a scenario without a served total falls back to
 * the theoretical volume, labelled as such.
 */
function Totals({ municipalityCount, totalMunicipalities, betaMunicipalityCount = 0, scenario, scopeUf }: Pick<
  PotentialPanelProps, 'municipalityCount' | 'totalMunicipalities' | 'betaMunicipalityCount' | 'scenario' | 'scopeUf'
>) {
  const t = useTranslations('Map');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const { data } = useSummaryStatistics();
  const tier = scopeUf === 'SP' && isServedScenario(scenario) ? data?.scenarios?.[scenario] : undefined;
  const headline = scopeUf === 'SP' ? (tier ? tier.ch4_m3_year : data?.total_biogas_m3_year) : undefined;
  return (
    <div className="text-ink-muted">
      <p>
        {municipalityCount}/{totalMunicipalities} {t('stat_strip.municipalities')} {scopeUf}
      </p>
      {headline !== undefined && (
        // The catalog's tip, not the summary's `description`: that one is Portuguese only.
        <p title={tier && isServedScenario(scenario) ? t(`scenario_${scenario}_tip`) : undefined}>
          <span className="font-semibold text-ink">{format.compact(headline)}</span> {tCommon('units.nm3_ch4_year')} ·{' '}
          {tier ? t(`scenario_${scenario}`) : t('stat_strip.theoretical')}
        </p>
      )}
      {betaMunicipalityCount > 0 && <p>{t('stat_strip.mg_beta', { count: format.number(betaMunicipalityCount) })}</p>}
    </div>
  );
}

export default function PotentialPanel({
  displayMetric = 'biomass_tons', onDisplayMetricChange, biomassType, onBiomassTypeChange,
  selectedResidues, onResiduesChange, scenario, onScenarioChange, visualizationMode, onVisualizationModeChange,
  daltonic = false, onToggleDaltonic, enabledCategories, unavailableResidues = NONE, scopeUf,
  municipalityCount, totalMunicipalities, betaMunicipalityCount, painting, onJump, pending,
}: PotentialPanelProps) {
  const t = useTranslations('Map');
  const metricText = useMetricText();

  if (pending || onJump) {
    return (
      <>
        {pending ?? (
          <>
            <p>{t('panel.potential_brazil')}</p>
            <button type="button" onClick={onJump} className={PANEL_BUTTON}>{t('panel.see_sp')}</button>
          </>
        )}
        <hr className={HAIRLINE} />
        <MapColourRows daltonic={daltonic} onToggleDaltonic={onToggleDaltonic} />
      </>
    );
  }

  const usable = (r: (typeof RESIDUE_META)[number]) => enabledCategories.includes(r.category) && !unavailableResidues.has(r.value);
  // A sector is held as the list of its residues: with all of them in, nothing is left out.
  const wholeSector =
    biomassType !== 'total' &&
    RESIDUE_META.filter((r) => r.category === biomassType && usable(r)).every((r) => selectedResidues.includes(r.value)) &&
    selectedResidues.every((v) => RESIDUE_META.find((r) => r.value === v)?.category === biomassType);
  const residueValue =
    selectedResidues.length === 0 || wholeSector
      ? t('panel.all_residues')
      : selectedResidues.length === 1
        ? t(`residues.${selectedResidues[0]}`)
        : t('panel.residues_picked', { count: selectedResidues.length });
  const toggleResidue = (r: ResidueType) =>
    onResiduesChange(selectedResidues.includes(r) ? selectedResidues.filter((x) => x !== r) : [...selectedResidues, r]);

  return (
    <>
      {painting && (
        <div className="mb-2 border-b border-line pb-2">
          <p>{t('panel.painting', { what: painting.what })}</p>
          <button type="button" onClick={painting.onBack} className={PANEL_LINK}>{t('panel.back_to_potential')}</button>
        </div>
      )}
      {onDisplayMetricChange && (
        <ValueSelect
          tour="map-metric"
          label={t('panel.show')}
          value={displayMetric}
          onChange={onDisplayMetricChange}
          options={DISPLAY_METRICS.map((m) => ({ value: m, label: metricText(m).label }))}
        />
      )}
      <ValueSelect<BiomassType>
        label={t('panel.origin')}
        value={biomassType}
        onChange={onBiomassTypeChange}
        options={[
          { value: 'total', label: t('panel.all_origins') },
          ...SECTORS.map((s) => ({
            value: s,
            label: t(`categories.${s}`),
            off: enabledCategories.includes(s) ? undefined : t('panel.no_data_in', { uf: scopeUf }),
          })),
        ]}
      />
      <PanelRow label={t('panel.residue')}>
        <InfoNote
          title={t('panel.residue')}
          label={`${t('panel.residue')}: ${residueValue}`}
          className="relative flex h-6 min-w-0 flex-1 items-center rounded-sm pr-5 text-left font-medium text-ink focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:h-11"
          trigger={
            <>
              <span className="truncate">{residueValue}</span>
              <ChevronDown className="absolute right-0 h-3 w-3 text-ink-muted" aria-hidden="true" />
            </>
          }
        >
          <p className="text-ink-muted">{t('panel.residue_note')}</p>
          {SECTORS.map((s) => (
            <div key={s} role="group" aria-label={t(`categories.${s}`)}>
              <p aria-hidden="true" className="mt-1.5 text-ink-muted">{t(`categories.${s}`)}</p>
              {RESIDUE_META.filter((r) => r.category === s).map((r) => (
                <CheckRow
                  key={r.value}
                  label={t(`residues.${r.value}`)}
                  on={selectedResidues.includes(r.value)}
                  off={usable(r) ? undefined : t('panel.no_data_in', { uf: scopeUf })}
                  onToggle={() => toggleResidue(r.value)}
                />
              ))}
            </div>
          ))}
          {selectedResidues.length > 0 && (
            <button type="button" onClick={() => onResiduesChange([])} className={PANEL_LINK}>{t('residueFilter.clearFilters')}</button>
          )}
        </InfoNote>
      </PanelRow>
      {onScenarioChange && (
        <TextChoice
          tour="map-scenario"
          label={t('scenario_label')}
          value={scenario}
          onChange={onScenarioChange}
          options={MAP_SCENARIOS.map(({ key }) => ({
            value: key,
            label: t(`scenario_${key}`),
            title: key === 'fronteira' || key === 'real' || key === 'ideal' ? t(`scenario_${key}_tip`) : undefined,
          }))}
        />
      )}
      <TextChoice<VisualizationMode>
        tour="map-viz"
        label={t('panel.drawing')}
        value={visualizationMode}
        onChange={onVisualizationModeChange}
        options={[
          { value: 'choropleth', label: t('panel.viz_colors') },
          { value: 'dots', label: t('vizModes.dots') },
          { value: 'symbols', label: t('vizModes.symbols') },
        ]}
      />
      <hr className={HAIRLINE} />
      <MapColourRows daltonic={daltonic} onToggleDaltonic={onToggleDaltonic} />
      <hr className={HAIRLINE} />
      <Totals
        municipalityCount={municipalityCount}
        totalMunicipalities={totalMunicipalities}
        betaMunicipalityCount={betaMunicipalityCount}
        scenario={scenario}
        scopeUf={scopeUf}
      />
    </>
  );
}
