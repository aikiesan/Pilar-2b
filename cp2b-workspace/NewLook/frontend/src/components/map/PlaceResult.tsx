'use client';

/**
 * What the short result card (MapResultCard) says about a picked place, for
 * each thing the map can paint:
 *
 *   CropResult       a crop's area from both sources with their served ratio,
 *                    or why it has none; the painted production or residue;
 *                    the rank and the served series;
 *   FeedstockResult  a herd, aquaculture or urban-waste value, as published
 *                    with its years on the card;
 *   BiogasResult     SP and MG: the painted metric and the methane beside it.
 *
 * Every figure is a served one. A missing value says so; a figure whose
 * request failed is left out, since "no data" would be a claim about the source.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { AreaProps, FeedstockMapResponse, MapResponse, Metric, TimeseriesResponse } from '@/features/monitor/api/types';
import { useFeedstockSeries, useTimeseries } from '@/features/monitor/api/queries';
import { SOURCE_COLOR } from '@/features/monitor/lib/classes';
import { ufKey } from '@/features/monitor/lib/keys';
import { rankWithin } from '@/features/monitor/lib/rank';
import type { MonitorState } from '@/features/monitor/lib/state';
import { useFormat } from '@/hooks/useFormat';
import { useMetricText } from '@/hooks/useMetricText';
import { useSelectionLabel } from '@/hooks/useSelectionLabel';
import type { MapScenarioKey } from '@/data/scenarioFactors';
import { PLANTED_FOREST, type FeedstockVariable } from '@/lib/feedstock';
import { getMetricSpec } from '@/lib/mapMetrics';
import { ufAbbreviation } from '@/lib/municipalitySearch';
import { municipalityStanding } from '@/lib/municipalityStanding';
import type { DisplayMetric, MunicipalityFeature } from '@/types/geospatial';
import type { BiomassType, ResidueType } from '@/types/map';
import MapResultCard, { type ResultFigure } from './MapResultCard';
import MiniSeries from './MiniSeries';
import { PlaceYears } from './MonitorCards';

interface Actions {
  onOpenProfile: () => void;
  onClose: () => void;
  sheet?: boolean;
}

type Units = Map<string, Pick<AreaProps, 'name' | 'uf'>>;

/** The points of the source the map paints; the two sources are never mixed. */
const pointsOf = (data: TimeseriesResponse | undefined, source: MapResponse['source']) =>
  data?.series.find((s) => s.source === source)?.points ?? [];

const valueIn = (points: readonly { year: number; value: number | null }[] | undefined, year: number) =>
  points?.find((p) => p.year === year)?.value ?? null;

/** Why bbp serves no ratio of the two areas that year. It is never divided here. */
function whyNoRatio(data: TimeseriesResponse, year: number): `no_ratio.${'no_class' | 'no_declared' | 'no_satellite' | 'not_comparable'}` {
  if (data.series.find((s) => s.source === 'mapbiomas')?.unavailable === 'no_class') return 'no_ratio.no_class';
  if (!valueIn(pointsOf(data, 'pam'), year)) return 'no_ratio.no_declared';
  // Both there and still no ratio: bbp compares only areas it can match (a municipality that was split, for one).
  return valueIn(pointsOf(data, 'mapbiomas'), year) === null ? 'no_ratio.no_satellite' : 'no_ratio.not_comparable';
}

export function CropResult({ release, state, area, name, map, failed = false, unitsByCode, preliminaryYears, satelliteYears, ...actions }: Actions & {
  release: number;
  state: MonitorState;
  area: AreaProps;
  name: string;
  /** Undefined while it loads. */
  map: MapResponse | undefined;
  /** The map's request failed: no figure, since nothing is known. */
  failed?: boolean;
  unitsByCode: Units;
  preliminaryYears: number[];
  /** The first and the last year the satellite maps the crop in the release. */
  satelliteYears?: readonly [number, number] | null;
  onSeeState?: () => void;
}) {
  const t = useTranslations('Map.card');
  const tm = useTranslations('monitor');
  const tBar = useTranslations('Map.monitor_bar');
  const format = useFormat();
  const other: Metric = state.qty === 'area' ? 'production' : 'area';
  const ratioPainted = map?.unit === '1';
  const request = { crop: state.crop, level: state.level, code: area.code };
  const painted = useTimeseries(release, { ...request, metric: state.qty });
  // The pair is the sheet's.
  const paired = useTimeseries(release, actions.sheet ? { ...request, metric: other } : null);

  const ranked = useMemo(() => {
    // A place's rank by the ratio would only say whose two sources differ most.
    if (!map || map.unavailable || map.unit === '1') return [];
    if (state.level === 'uf') return rankWithin(map.values, () => 'BR', 'BR');
    return area.uf ? rankWithin(map.values, (code) => unitsByCode.get(code)?.uf, area.uf) : [];
  }, [map, state.level, area.uf, unitsByCode]);
  const own = ranked.find((r) => r.code === area.code);
  const context = own
    ? state.level === 'uf'
      ? t('rank_country', { rank: own.rank, n: ranked.length })
      : t('rank_state', { rank: own.rank, n: ranked.length, units: tm(`levels_plural.${state.level}`), uf: area.uf ?? '' })
    : undefined;

  // Amounts only: a 0 reads as the map draws it, "zero or not reported". undefined is still loading.
  const figure = (metric: Metric, served: number | null | undefined, unit: string, year: number | null): ResultFigure => ({
    label: year === null ? tm(`metrics.${metric}`) : t('in_year', { metric: tm(`metrics.${metric}`), year }),
    value: served ? format.compact(served) : served === undefined ? undefined : null,
    unit,
    noValue: tm('legend.novalue'),
  });
  // The two areas of the year on screen, never added up or averaged. Without the other source's answer the card keeps its one figure.
  const year = map?.year ?? state.year;
  const compared = state.qty === 'area' && year !== null && !painted.error && (map !== undefined || !failed);
  const areaFrom = (source: 'mapbiomas' | 'pam'): ResultFigure => {
    const served = painted.data && valueIn(pointsOf(painted.data, source), year as number);
    const outside = source === 'mapbiomas' && satelliteYears && ((year as number) < satelliteYears[0] || (year as number) > satelliteYears[1]);
    const notMapped = painted.data?.series.find((s) => s.source === source)?.unavailable === 'no_class';
    return {
      ...figure('area', map?.source === source ? (map.values[area.code] ?? null) : served, painted.data?.unit ?? map?.unit ?? '', year),
      label: t(source === 'pam' ? 'area_pam' : 'area_mapbiomas', { year: String(year) }),
      noValue: notMapped ? t('not_mapped') : outside ? t('no_map_this_year') : tm('legend.novalue'),
    };
  };
  const ratio = compared && painted.data ? valueIn(painted.data.ratio?.points, year) : null;
  const pairNote = !compared || !painted.data
    ? undefined
    : ratio !== null
      ? t('ratio', { value: format.number(ratio, { decimals: 2, minDecimals: 2 }) })
      : t(whyNoRatio(painted.data, year));

  const figures: ResultFigure[] = [];
  if (map) {
    if (!compared && ratioPainted) {
      // The two areas did not load: the ratio on the map is still known.
      const served = map.values[area.code] ?? null;
      figures.push({
        label: t('in_year', { metric: tBar('ratio_name'), year: map.year }),
        value: served === null ? null : format.number(served, { decimals: 2, minDecimals: 2 }),
        noValue: t('ratio_none'),
      });
    } else if (!compared) figures.push(figure(state.qty, map.unavailable ? null : (map.values[area.code] ?? null), map.unit, map.year));
    if (actions.sheet && !paired.error) {
      // Always the declared one: the satellite's production is a model, never shown on this map.
      const declared = figure(other, paired.data ? valueIn(pointsOf(paired.data, 'pam'), map.year) : undefined, paired.data?.unit ?? '', map.year);
      figures.push(other === 'production' ? { ...declared, label: t('production_pam', { year: String(map.year) }) } : declared);
    }
  } else if (!failed && !compared) {
    figures.push(figure(state.qty, undefined, '', state.year));
  }

  const points = map ? pointsOf(painted.data, map.source).filter((p) => state.prelim || !preliminaryYears.includes(p.year)) : [];
  const years = points.filter((p) => p.value !== null).map((p) => p.year);

  return (
    <MapResultCard
      title={state.level !== 'uf' && area.uf ? `${name}, ${area.uf}` : name}
      context={context}
      rank={own && t('rank_short', { rank: own.rank, n: ranked.length })}
      figures={figures}
      pair={compared ? [areaFrom('mapbiomas'), areaFrom('pam')] : undefined}
      pairNote={pairNote}
      chart={
        map && !ratioPainted && years.length > 1 ? (
          <MiniSeries
            label={t('series_aria', { metric: tm(`metrics.${state.qty}`), from: Math.min(...years), to: Math.max(...years) })}
            points={points}
            color={map.source === 'mapbiomas' ? SOURCE_COLOR.mapbiomas : SOURCE_COLOR.pam}
          />
        ) : undefined
      }
      years={map && !ratioPainted && <PlaceYears points={points} years={points.map((p) => p.year)} year={map.year} unit={map.unit} />}
      {...actions}
    />
  );
}

export function FeedstockResult({ variable, data, area, unitsByCode, ...actions }: Actions & {
  variable: FeedstockVariable;
  /** Undefined while it loads. */
  data: FeedstockMapResponse | undefined;
  area: { code: string; name?: string | null; uf?: string };
  unitsByCode: Units;
}) {
  const t = useTranslations('Map.card');
  const tBar = useTranslations('Map.monitor_bar');
  const format = useFormat();
  const ranked = useMemo(
    () => (data && area.uf ? rankWithin(data.values, (code) => unitsByCode.get(code)?.uf, area.uf) : []),
    [data, area.uf, unitsByCode],
  );
  const own = ranked.find((r) => r.code === area.code);
  const series = useFeedstockSeries(
    variable === PLANTED_FOREST || actions.sheet ? null : { variable, level: 'municipality', code: area.code },
  );
  const value = data ? data.values[area.code] ?? null : undefined;
  const metric = tBar(`feedstock.${variable}`);
  const name = area.name ?? area.code;

  return (
    <MapResultCard
      title={area.uf ? `${name}, ${area.uf}` : name}
      context={own && area.uf ? tBar('rank', { rank: own.rank, n: ranked.length, uf: area.uf }) : undefined}
      rank={own && t('rank_short', { rank: own.rank, n: ranked.length })}
      figures={[
        {
          label: data ? t('in_year', { metric, year: data.year }) : metric,
          value: typeof value === 'number' ? format.compact(value) : value,
          unit: !data ? undefined : tBar.has(`units.${data.unit}`) ? tBar(`units.${data.unit}`) : data.unit,
        },
      ]}
      years={data && <PlaceYears points={series.data?.points} years={data.years} year={data.year} unit={data.unit} />}
      {...actions}
    />
  );
}

const N4_FIELD = 'ch4_cp2b_n4_m3_year';

export function BiogasResult({ municipality, features, metric, scenario, biomassType, selectedResidues, ...actions }: Actions & {
  municipality: MunicipalityFeature;
  features: readonly MunicipalityFeature[];
  metric: DisplayMetric;
  scenario: MapScenarioKey;
  biomassType: BiomassType;
  selectedResidues: ResidueType[];
}) {
  const t = useTranslations('Map');
  const format = useFormat();
  const metricText = useMetricText();
  const selection = useSelectionLabel()(biomassType, selectedResidues);
  const props = municipality.properties;
  const code = String(props.ibge_code);
  const uf = ufAbbreviation(code) ?? '';
  const standing = useMemo(() => municipalityStanding(features, code, N4_FIELD), [features, code]);

  const figure = (of: DisplayMetric, type: BiomassType, residues: ResidueType[], label: string): ResultFigure => {
    const spec = getMetricSpec(of);
    const raw = spec.rawValue(props, { biomassType: type, selectedResidues: residues, scenario }).value;
    return { label, value: raw === null ? null : format.compact(spec.toDisplay(raw)), unit: metricText(of).unit };
  };
  // The painted figure, named for what is painted: the metric and, when filtered, the residue or sector.
  const filtered = biomassType !== 'total' || selectedResidues.length > 0;
  const label = metricText(metric).label;
  const methane = (props as unknown as Record<string, unknown>)[N4_FIELD];

  return (
    <MapResultCard
      title={uf ? `${props.name}, ${uf}` : String(props.name)}
      context={standing ? t('card.rank_methane', { rank: standing.stateRank, n: standing.stateCount, uf }) : undefined}
      rank={standing ? t('card.rank_short_methane', { rank: standing.stateRank, n: standing.stateCount }) : undefined}
      figures={[
        figure(metric, biomassType, selectedResidues, filtered ? `${label}, ${selection}` : label),
        metric === 'biomass_tons'
          ? {
              label: t('profilePanel.n4_label'),
              value: typeof methane === 'number' && Number.isFinite(methane) ? format.compact(methane) : null,
              unit: t('profilePanel.nm3_year'),
            }
          : figure('biomass_tons', 'total', [], metricText('biomass_tons').label),
      ]}
      {...actions}
    />
  );
}
