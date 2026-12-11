'use client';

/**
 * /map's Brazil scope: the national bbp biomass view, from the Monitor API.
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
import type { AreaProps } from '@/features/monitor/api/types';
import { useHiddenClasses } from '@/features/monitor/components/useHiddenClasses';
import { useAreas, useCrops, useGeometry, useMapValues, useReleases } from '@/features/monitor/api/queries';
import { parseState, resolveState, serializeState, yearsFor, type MonitorState } from '@/features/monitor/lib/state';
import { useMonitorFormat } from '@/features/monitor/components/useMonitorFormat';
import { isSynthetic } from '@/features/monitor/components/SyntheticBanner';
import { ufKey } from '@/features/monitor/lib/keys';

/** Writes the view into the current query, keeping the parameters that belong to /map. */
export function writeBrazilUrl(next: MonitorState): void {
  if (typeof window === 'undefined') return;
  const current = window.location.search.replace(/^\?/, '');
  const query = serializeState(next, new URLSearchParams(current));
  if (query !== current) window.history.replaceState(null, '', `${window.location.pathname}?${query}`);
}

/**
 * /map's Brasil is the Biomass Monitor bar's view: PAM, filled, opening on cana when the link names
 * no crop (spec 2026-12-10). The Monitor's own page keeps every source and display.
 */
const MAP_VIEW = { source: 'pam', display: 'fill' } as const;
function parseMapView(initialSearch: string): MonitorState {
  const search = new URLSearchParams(initialSearch);
  const state = parseState(search);
  return { ...state, crop: search.has('crop') ? state.crop : 'sugarcane', ...MAP_VIEW };
}

export function useBrazilView(enabled: boolean, initialSearch: string) {
  const t = useTranslations('monitor');
  const f = useMonitorFormat();
  const [hovered, setHovered] = useState<string | null>(null);

  const releases = useReleases(enabled);
  const current = enabled ? releases.data?.releases.find((r) => r.is_current) : undefined;
  // Every other request waits for the release id, so in SP and MG none of them runs.
  const release = current?.release_id ?? null;
  const preliminaryYears = useMemo(() => current?.preliminary_years ?? [], [current]);
  const crops = useCrops(release);

  const [raw, setRaw] = useState<MonitorState>(() => parseMapView(initialSearch));
  const state: MonitorState = useMemo(
    () => (crops.data ? resolveState(raw, crops.data.crops, preliminaryYears) : raw),
    [raw, crops.data, preliminaryYears],
  );

  // Hidden classes belong to one ramp: a switch between magnitude and ratio starts with all shown (PR #79).
  const { hidden, toggle: toggleClass, showAll: showAllClasses } = useHiddenClasses(
    state.source === 'ratio' ? 'ratio' : 'magnitude',
  );

  // Put the resolved view (default year, fitted options) in the URL, so it can be shared as is.
  useEffect(() => {
    if (enabled && crops.data) writeBrazilUrl(state);
  }, [enabled, crops.data, state]);

  const update = useCallback(
    (patch: Partial<MonitorState>) => {
      const next = { ...state, ...patch, ...MAP_VIEW };
      setRaw(crops.data ? resolveState(next, crops.data.crops, preliminaryYears) : next);
    },
    [state, crops.data, preliminaryYears],
  );

  const geometry = useGeometry(release, state.level);
  const municipalities = useGeometry(release, 'municipality');
  const states = useGeometry(release, 'uf');
  const rgints = useAreas(release, 'rgint');
  const values = useMapValues(
    release,
    state.year === null
      ? null
      : { crop: state.crop, metric: state.qty, source: state.source, year: state.year, level: state.level },
  );

  const unitsByCode = useMemo(() => {
    const byCode = new Map<string, AreaProps>();
    geometry.data?.features.forEach((feature) => byCode.set(feature.properties.code, feature.properties));
    return byCode;
  }, [geometry.data]);
  const searchAreas = useMemo(
    () => municipalities.data?.features.map((feature) => feature.properties) ?? [],
    [municipalities.data],
  );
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
    (code: string) => {
      const unit = unitsByCode.get(code);
      const name = areaName(unit, code) + (unit?.uf && state.level !== 'uf' ? ` (${unit.uf})` : '');
      const map = values.data;
      if (!map || map.unavailable) return name;
      const v = map.values[code];
      if (v === null || v === undefined) return `${name}: ${map.unit === '1' ? t('legend.blank') : t('legend.novalue')}`;
      return `${name}: ${f.value(v, map.unit)}${map.unit === '1' ? '' : ` ${map.unit}`}`;
    },
    [unitsByCode, areaName, state.level, values.data, t, f],
  );
  const gridLabel = useCallback(
    (value: number, axis: 'lat' | 'lon') =>
      value === 0
        ? '0°'
        : t(axis === 'lat' ? (value < 0 ? 'map.lat_s' : 'map.lat_n') : 'map.lon_w', { v: Math.abs(value) }),
    [t],
  );

  const selectedCode = enabled && state.area && unitsByCode.has(state.area) ? state.area : null;
  const crop = crops.data?.crops.find((c) => c.code === state.crop);
  const years = yearsFor(crop, state, preliminaryYears);
  const label = current?.label;

  return {
    releases,
    release,
    label,
    synthetic: isSynthetic(label),
    preliminaryYears,
    crops,
    years,
    state,
    update,
    geometry,
    states,
    values,
    unitsByCode,
    searchAreas,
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
