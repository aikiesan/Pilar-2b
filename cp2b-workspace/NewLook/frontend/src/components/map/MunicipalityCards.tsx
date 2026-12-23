'use client';

/**
 * The Municípios tab's cards: one municipality's biomethane and what is near
 * it, or two side by side. Every figure is one the map already holds, read
 * through lib/compare; what it does not have reads "sem dado", never 0.
 */
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { useFormat } from '@/hooks/useFormat';
import type { MapScenarioKey } from '@/data/scenarioFactors';
import { loginHref } from '@/lib/authRedirect';
import { compareSide, kmDecimals, type CompareSide, type FigureState } from '@/lib/compare';
import type { SitingIndicators } from '@/lib/mapAnalyses';
import type { MapToolAccess } from '@/lib/mapToolAccess';
import { currentMapSearch, writeMapToolParams } from '@/lib/mapTools';
import { ufAbbreviation } from '@/lib/municipalitySearch';
import { sectorAmounts, SPLIT_SECTORS, type SplitSector } from '@/lib/sectorSplit';
import type { MunicipalityFeature } from '@/types/geospatial';
import { CARD_LINK, CARD_PRIMARY, CARD_SECONDARY, CardRow, MapCard } from './cardParts';
import OriginBreakdown from './OriginBreakdown';
import { useMillions } from './useMillions';

interface Data {
  /** Every municipality the map holds: the rank reads the state's. */
  features: readonly MunicipalityFeature[];
  scenario: MapScenarioKey;
  siting: SitingIndicators | null;
  /** Where the pipelines and plants stand: only `ready` lets a missing one read "sem dado". */
  sitingState: FigureState;
}

interface Side extends CompareSide {
  parts: Record<SplitSector, number> | null;
}

/** One place's figures; a served zero has three zeros, not "sem dado". */
function sideOf(feature: MunicipalityFeature, { features, scenario, siting }: Data): Side {
  const side = compareSide(feature.properties, features, scenario, siting, undefined);
  const total = side.biomethane;
  if (!total) return { ...side, parts: total === 0 ? { agricultural: 0, livestock: 0, urban: 0 } : null };
  // The split comes in the map's display unit (per day): its shares are what the yearly total takes.
  const split = sectorAmounts(feature.properties, 'biomethane_m3', { biomassType: 'total', selectedResidues: [], scenario });
  const parts = split?.parts;
  if (!parts) return { ...side, parts: null };
  const yearly = (s: SplitSector) => (parts[s] / split.total) * total;
  return { ...side, parts: { agricultural: yearly('agricultural'), livestock: yearly('livestock'), urban: yearly('urban') } };
}

/** A distance to the pipeline, or why there is none to say. */
function useKm(state: FigureState) {
  const t = useTranslations('Map.ranking');
  const missing = useMissing(state);
  const { number } = useFormat();
  return (km: number | null) => (km !== null ? t('km', { km: number(km, { decimals: kmDecimals(km) }) }) : missing);
}

/** The words for a missing pipeline or plant count: "sem dado" only once the answer is in. */
function useMissing(state: FigureState) {
  const t = useTranslations('Map');
  return state === 'loading' ? t('card.loading') : state === 'failed' ? t('compare.failed') : t('ranking.no_data');
}

export function MunicipalityCard({ feature, onCompare, onProject, onOpenProfile, onClose, ...data }: Data & {
  feature: MunicipalityFeature;
  onCompare: () => void;
  onProject: () => void;
  onOpenProfile: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('Map.ranking');
  const tc = useTranslations('Map.card');
  const format = useFormat();
  const km = useKm(data.sitingState);
  const missing = useMissing(data.sitingState);
  const side = sideOf(feature, data);
  const uf = ufAbbreviation(side.code);
  return (
    <MapCard title={uf ? `${side.name}, ${uf}` : side.name} closeLabel={tc('close')} onClose={onClose} testId="municipality-card">
      {side.biomethane === null ? (
        <p>{t('no_data')}</p>
      ) : (
        <>
          <p>
            <span className="text-[17px] font-semibold leading-[22px] tabular-nums">
              {format.compact(side.biomethane, side.biomethane >= 1e6 ? { decimals: 1 } : undefined)}
            </span>{' '}
            {t('per_year')}
          </p>
          {side.rank && <p className="text-ink-muted">{t('position', { rank: side.rank.position, n: side.rank.of })}</p>}
          {side.parts && <OriginBreakdown parts={side.parts} />}
        </>
      )}
      <dl className="mt-1.5 border-t border-line pt-1.5">
        <CardRow label={t('pipeline')}>{km(side.pipelineKm)}</CardRow>
        <CardRow label={t('plants')}>
          {side.biogasPlants === null ? missing : side.biogasPlants === 0 ? t('no_plants') : side.biogasPlants}
        </CardRow>
      </dl>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={onCompare} className={CARD_SECONDARY}>{t('compare')}</button>
        <button type="button" onClick={onProject} className={CARD_PRIMARY}>{t('project_here')}</button>
      </div>
      <button type="button" onClick={onOpenProfile} className={`mt-1 ${CARD_LINK}`}>{tc('full_profile')}</button>
    </MapCard>
  );
}

export function CompareCard({ pair, access, onFull, onClose, ...data }: Data & {
  /** One or two municipalities, in the order picked. */
  pair: readonly MunicipalityFeature[];
  access: MapToolAccess;
  /** The Comparar window, with land cover and residues. */
  onFull: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('Map.ranking');
  const tm = useTranslations('Map');
  const millions = useMillions();
  const km = useKm(data.sitingState);
  const frame = (children: ReactNode) => (
    <MapCard title={t('compare_title')} closeLabel={t('compare_close')} onClose={onClose} testId="compare-card">{children}</MapCard>
  );
  if (access === 'loading') return frame(<p role="status" className="mt-1 text-ink-muted">{tm('card.loading')}</p>);
  if (access === 'sign_in') {
    const next = `/map?${writeMapToolParams(currentMapSearch(), { tool: 'compare', compare: { pair: pair.map((f) => String(f.properties.ibge_code)) } })}`;
    return frame(
      <>
        <p className="mt-1 font-semibold">{tm('compare.signed_out_title')}</p>
        <p className="mb-2 mt-0.5 text-ink-muted">{tm('compare.signed_out_body')}</p>
        <Link href={loginHref(next)} className={CARD_PRIMARY}>{tm('compare.sign_in')}</Link>
      </>,
    );
  }
  if (access === 'pending') {
    return frame(
      <>
        <p className="mt-1 font-semibold">{tm('mapTools.pending_title')}</p>
        <p className="mt-0.5 text-ink-muted">{tm('mapTools.pending_body')}</p>
      </>,
    );
  }
  const sides = pair.map((f) => sideOf(f, data));
  if (sides.length === 0) return null;

  type Row = { key: string; label: string; of: (s: Side) => number | null; text: (value: number | null) => string; less?: boolean };
  const amount = (value: number | null) => (value === null ? t('no_data') : millions(value));
  const rows: Row[] = [
    { key: 'total', label: t('rows.total'), of: (s) => s.biomethane, text: amount },
    ...SPLIT_SECTORS.map((o): Row => ({ key: o, label: tm(`categories.${o}`), of: (s) => s.parts?.[o] ?? null, text: amount })),
    { key: 'rank', label: t('rows.rank'), of: (s) => s.rank?.position ?? null, text: (v) => (v === null ? t('no_data') : t('position_only', { rank: v })), less: true },
    { key: 'pipeline', label: t('rows.pipeline'), of: (s) => s.pipelineKm, text: km, less: true },
  ];
  /** The better of the two in bold; neither, when they are equal or one is missing. */
  const best = (row: Row, i: number) => {
    const [a, b] = sides.map(row.of);
    // Two that read the same are the same: the parts are sums, and carry a speck of rounding.
    if (sides.length < 2 || a === null || b === null || row.text(a) === row.text(b)) return false;
    return (row.less ? a < b : a > b) === (i === 0);
  };
  return frame(
    <>
      <table className="mt-1 w-full table-fixed">
        <thead>
          <tr>
            <td className="w-[64px]" />
            {sides.map((s) => <th key={s.code} scope="col" className="pb-1 pl-2 text-right align-bottom font-semibold leading-tight">{s.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className="h-[22px] text-left font-normal text-ink-muted">{row.label}</th>
              {sides.map((s, i) => (
                <td key={s.code} className={`pl-2 text-right tabular-nums ${best(row, i) ? 'font-semibold' : ''}`}>{row.text(row.of(s))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-ink-muted">{sides.length < 2 ? t('compare_pick', { name: sides[0].name }) : t('compare_note')}</p>
      {sides.length === 2 && <button type="button" onClick={onFull} className={`mt-1 ${CARD_LINK}`}>{t('compare_more')}</button>}
    </>,
  );
}
