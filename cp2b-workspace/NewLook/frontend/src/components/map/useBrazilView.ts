'use client';

/**
 * The Monitor's own map on /map: Brazil, or one region or state of it, with the
 * national bbp biomass data from the Monitor API.
 *
 * A place narrower than the country is the same view cut to it: its values and
 * classes come from the API's own filter, its municipalities are the national
 * outlines with its code, and it is always seen by municipality. What the reader
 * chose (crop, year, Brazil's division) is kept as it was chosen and fitted to
 * each place: a crop the place never had gives way to the one with the largest
 * area there, and comes back with the next place that has it.
 *
 * The same order of requests as the Monitor's own page (MonitorClient), copied
 * here rather than imported so /map keeps its own shell: /releases first, so
 * every other key carries the concrete current release id; then /crops to fit
 * the view to what the release offers (resolveState); then the geometry of the
 * level and the /map values of the view.
 *
 * With `enabled` off (the SP and MG scopes) it asks for nothing and writes
 * nothing. With it on, the view is written into the URL with serializeState,
 * which keeps every /map parameter around the Monitor's own (crop, qty,
 * source, level, year, area, prelim, display). The view lives in React state,
 * read once from the link, so the URL is its mirror and a scope switch away
 * and back finds it as it was.
 *
 * Nothing here computes a value: breaks, values and counts come from /map as
 * served; the tooltip only formats them.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { inScope, placeOfScope, placeParams, SCOPE_BRAZIL, type MapScope } from '@/data/brazilStates';
import type { AreaProps, Crop, GeometryResponse, MapResponse, PlaceCropsResponse } from '@/features/monitor/api/types';
import { useHiddenClasses } from '@/features/monitor/components/useHiddenClasses';
import { useAreas, useCrops, useGeometry, usePlaceCrops, useReleases } from '@/features/monitor/api/queries';
import { parseState, resolveState, serializeState, type MonitorState } from '@/features/monitor/lib/state';
import { useMonitorFormat } from '@/features/monitor/components/useMonitorFormat';
import { isSynthetic } from '@/features/monitor/components/SyntheticBanner';
import { shownValue } from '@/features/monitor/lib/classes';
import { ufKey } from '@/features/monitor/lib/keys';
import { offersSource, onPlaceYear, sourceHere, yearsIn } from '@/lib/placeYears';
import { STILL, useYearMaps, type YearMotion } from './useYearMaps';

/** Writes the view into the current query, keeping the parameters that belong to /map. */
export function writeBrazilUrl(next: MonitorState): void {
  if (typeof window === 'undefined') return;
  const current = window.location.search.replace(/^\?/, '');
  const query = serializeState(next, new URLSearchParams(current));
  if (query !== current) window.history.replaceState(null, '', `${window.location.pathname}?${query}`);
}

/**
 * /map's Brasil is the Monitor tab's view: filled, the declared numbers (PAM) unless the reader asks
 * for the satellite's area or the ratio of the two, opening on cana when the link names no crop. The
 * Monitor's own page keeps every display.
 */
const mapView = (state: MonitorState): MonitorState => ({
  ...state,
  source: state.qty === 'area' ? state.source : 'pam',
  display: 'fill',
});
/** The satellite's area and the ratio, only for a crop that has them (in this place, when one is given). */
const fitSource = (state: MonitorState, crops: Crop[], preliminary: number[], here?: PlaceCropsResponse): MonitorState => ({
  ...state,
  source: sourceHere(state, crops.find((c) => c.code === state.crop), preliminary, here),
});
function parseMapView(initialSearch: string, scope: MapScope): MonitorState {
  const search = new URLSearchParams(initialSearch);
  // An old link names the municipality as São Paulo's do (?m=).
  if (scope !== SCOPE_BRAZIL && !search.has('area') && search.has('m')) search.set('area', search.get('m') as string);
  const state = parseState(search);
  return mapView({ ...state, crop: search.has('crop') ? state.crop : 'sugarcane' });
}

/** The features of the place, all of them for the country. */
const cutTo = (scope: MapScope, data: GeometryResponse | undefined): GeometryResponse | undefined =>
  !data || scope === SCOPE_BRAZIL
    ? data
    : { ...data, features: data.features.filter(({ properties: p }) => inScope(scope, p.level === 'uf' ? p.cd_uf ?? '' : p.code)) };

/** The reader's view as this place can show it. */
function fitToPlace(state: MonitorState, crops: Crop[], preliminary: number[], here: PlaceCropsResponse | undefined): MonitorState {
  const fit = (code: string): MonitorState | null => {
    const fitted = resolveState(fitSource({ ...state, crop: code }, crops, preliminary, here), crops, preliminary);
    if (!here) return fitted;
    const years = yearsIn(here, crops.find((c) => c.code === fitted.crop), fitted, preliminary);
    return years.length === 0 ? null : onPlaceYear(fitted, years);
  };
  const largest = [...(here?.crops ?? [])].sort((a, b) => (b.area_ha ?? -1) - (a.area_ha ?? -1)).map((c) => c.code);
  for (const code of [state.crop, ...largest]) {
    const fitted = fit(code);
    if (fitted) return fitted;
  }
  return resolveState(fitSource(state, crops, preliminary), crops, preliminary);
}

export function useBrazilView(enabled: boolean, initialSearch: string, motion: YearMotion = STILL, scope: MapScope = SCOPE_BRAZIL) {
  // SP and MG have their own view: while it is on, this one stands as the country's.
  const within = enabled ? scope : SCOPE_BRAZIL;
  const place = placeOfScope(within);
  const t = useTranslations('monitor');
  const f = useMonitorFormat();
  const [hovered, setHovered] = useState<string | null>(null);

  const releases = useReleases(enabled);
  const current = enabled ? releases.data?.releases.find((r) => r.is_current) : undefined;
  // Every other request waits for the release id, so in SP and MG none of them runs.
  const release = current?.release_id ?? null;
  const preliminaryYears = useMemo(() => current?.preliminary_years ?? [], [current]);
  const crops = useCrops(release);
  const placeCrops = usePlaceCrops(release, place);
  const here = place ? placeCrops.data : undefined;
  // Until what the place grows is known, nothing is asked or written that may have to change.
  const waiting = place !== undefined && !placeCrops.data && !placeCrops.error;

  const [raw, setRaw] = useState<MonitorState>(() => parseMapView(initialSearch, scope));
  const state: MonitorState = useMemo(() => {
    const own: MonitorState = place
      ? { ...raw, level: 'municipality', area: raw.area && inScope(within, raw.area) ? raw.area : null }
      : raw;
    return crops.data ? fitToPlace(own, crops.data.crops, preliminaryYears, here) : own;
  }, [raw, crops.data, preliminaryYears, here, place, within]);

  // Hidden classes belong to one ramp: a switch between magnitude and ratio starts with all shown (PR #79).
  const { hidden, toggle: toggleClass, showAll: showAllClasses } = useHiddenClasses(
    state.source === 'ratio' ? 'ratio' : 'magnitude',
  );

  // Put the resolved view (default year, fitted options) in the URL, so it can be shared as is.
  useEffect(() => {
    if (enabled && crops.data && !waiting) writeBrazilUrl(state);
  }, [enabled, crops.data, waiting, state]);

  const update = useCallback(
    (patch: Partial<MonitorState>) => {
      // A place is seen by municipality; the country keeps the division it had.
      // A pick changes nothing the reader chose: a crop this place lacks stays chosen for the next one.
      const from = Object.keys(patch).every((key) => key === 'area' || key === 'level') ? raw : state;
      const next = mapView({ ...from, level: raw.level, ...patch });
      setRaw(crops.data ? resolveState(fitSource(next, crops.data.crops, preliminaryYears), crops.data.crops, preliminaryYears) : next);
    },
    [state, raw, crops.data, preliminaryYears],
  );

  /** Back and Forward: the view as that link describes it. */
  const restore = useCallback((search: string, there: MapScope) => {
    const linked = parseMapView(search, there);
    // The link of a place that had not loaded yet names only the place and its municipality.
    const named = new URLSearchParams(search).has('crop');
    // A place is always seen by municipality; the country's own division waits for it.
    setRaw((prev) => (named ? { ...linked, level: there === SCOPE_BRAZIL ? linked.level : prev.level } : { ...prev, area: linked.area }));
  }, []);

  const national = useGeometry(release, state.level);
  const nationalStates = useGeometry(release, 'uf');
  const geometry = { ...national, data: useMemo(() => cutTo(within, national.data), [within, national.data]) };
  const states = { ...nationalStates, data: useMemo(() => cutTo(within, nationalStates.data), [within, nationalStates.data]) };
  const rgints = useAreas(release, 'rgint');
  const crop = crops.data?.crops.find((c) => c.code === state.crop);
  const years = useMemo(() => yearsIn(here, crop, state, preliminaryYears), [here, crop, state, preliminaryYears]);
  const missingCrops: ReadonlySet<string> = useMemo(
    () =>
      new Set(
        here && crops.data
          ? crops.data.crops
              .filter((c) => yearsIn(here, c, resolveState(fitSource({ ...state, crop: c.code }, crops.data!.crops, preliminaryYears, here), crops.data!.crops, preliminaryYears), preliminaryYears).length === 0)
              .map((c) => c.code)
          : [],
      ),
    [here, crops.data, state, preliminaryYears],
  );
  const values = useYearMaps(
    release,
    state.year === null || waiting
      ? null
      : { crop: state.crop, metric: state.qty, source: state.source, year: state.year, level: state.level, ...placeParams(place) },
    years,
    preliminaryYears,
    motion,
  );

  const unitsByCode = useMemo(() => {
    const byCode = new Map<string, AreaProps>();
    geometry.data?.features.forEach((feature) => byCode.set(feature.properties.code, feature.properties));
    return byCode;
  }, [geometry.data]);
  const rgintName = useMemo(() => {
    const names = new Map<string, string>();
    rgints.data?.areas.forEach((a) => a.name && names.set(a.code, a.name));
    return names;
  }, [rgints.data]);

  const areaName = useCallback(
    (unit: AreaProps | undefined, code: string) =>
      unit?.name ?? (t.has(`uf.${ufKey(code)}`) ? t(`uf.${ufKey(code)}`) : code),
    [t],
  );
  const tooltip = useCallback(
    (code: string, map: MapResponse | undefined) => {
      const unit = unitsByCode.get(code);
      const name = areaName(unit, code) + (unit?.uf && state.level !== 'uf' ? ` (${unit.uf})` : '');
      if (!map || map.unavailable) return name;
      const v = shownValue(map.values[code], map.unit);
      if (v === null) return `${name}: ${map.unit === '1' ? t('legend.blank') : t('legend.novalue')}`;
      return `${name}: ${f.value(v, map.unit)}${map.unit === '1' ? '' : ` ${map.unit}`}`;
    },
    [unitsByCode, areaName, state.level, t, f],
  );
  const gridLabel = useCallback(
    (value: number, axis: 'lat' | 'lon') =>
      value === 0
        ? '0°'
        : t(axis === 'lat' ? (value < 0 ? 'map.lat_s' : 'map.lat_n') : 'map.lon_w', { v: Math.abs(value) }),
    [t],
  );

  const selectedCode = enabled && state.area && unitsByCode.has(state.area) ? state.area : null;
  const label = current?.label;

  return {
    releases,
    release,
    label,
    synthetic: isSynthetic(label),
    preliminaryYears,
    crops,
    /** The crops the place has no value for, in any year on offer. */
    missingCrops,
    years,
    hasSatellite: offersSource('mapbiomas', state, crop, preliminaryYears, here),
    /** The two sources share a year on offer, so there is a ratio to paint. */
    hasRatio: offersSource('ratio', state, crop, preliminaryYears, here),
    state,
    update,
    restore,
    geometry,
    states,
    values,
    unitsByCode,
    rgintName,
    areaName,
    tooltip,
    gridLabel,
    selectedCode,
    selectedArea: selectedCode ? unitsByCode.get(selectedCode) : undefined,
    hovered,
    setHovered,
    hidden,
    toggleClass,
    showAllClasses,
  };
}

export type BrazilView = ReturnType<typeof useBrazilView>;
