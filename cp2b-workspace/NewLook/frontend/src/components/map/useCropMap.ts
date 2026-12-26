'use client';

/**
 * The Biomass Monitor bar's view in São Paulo and Minas Gerais.
 *
 * SP and MG open on their biogas view ("O mapa mostra"). Picking a crop in
 * the bar paints it over that view, the way an analysis paints; clearing it
 * goes back. The values are the Monitor's at municipality level (/monitor/map)
 * for the state in view, with that state's own classes, so the map uses all
 * its colours. The area is the declared one (PAM) unless the reader asks for
 * the satellite's (MapBiomas) or the ratio of the two, which exist for some
 * crops and for area only.
 *
 * Nothing is asked of the Monitor until the bar is used (opened, or a crop
 * picked, or a link that names one): São Paulo's first load stays as light as
 * it was. The pick (crop, qty, year, and the source when it is not the declared one)
 * lives in the URL with the Monitor's own names, so a link reopens it; the
 * Brazil-only parameters (level, area, display) are not written here. Brasil keeps its own view
 * (useBrazilView); the bar binds to whichever scope is on.
 *
 * Nothing here computes a value: years and fitting come from the Monitor's
 * resolveState, values and breaks from /map as served.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MapSource, Metric } from '@/features/monitor/api/types';
import { useCrops, usePlaceCrops, useReleases } from '@/features/monitor/api/queries';
import { DEFAULT_STATE, parseState, resolveState, type MonitorState } from '@/features/monitor/lib/state';
import { offersSource, onPlaceYear, sourceHere, yearsIn } from '@/lib/placeYears';
import { STILL, useYearMaps, type YearMotion } from './useYearMaps';

export interface CropPick {
  crop: string | null;
  qty: Metric;
  year: number | null;
  /** The declared area (PAM), the one counted in satellite images (MapBiomas), or their ratio. */
  source: MapSource;
}

const NONE: CropPick = { crop: null, qty: 'area', year: null, source: 'pam' };
const PICK_PARAMS = ['crop', 'qty', 'year', 'source'] as const;

/** The bar's crop from a link: only when the link names one. */
function pickFromSearch(search: string): CropPick {
  const params = new URLSearchParams(search);
  if (!params.has('crop')) return NONE;
  const state = parseState(params);
  return { crop: state.crop, qty: state.qty, year: state.year, source: state.source };
}

/** Writes the pick into the current query (or removes it), keeping every other parameter. */
function writePickUrl(pick: CropPick): void {
  if (typeof window === 'undefined') return;
  const current = window.location.search.replace(/^\?/, '');
  const search = new URLSearchParams(current);
  PICK_PARAMS.forEach((key) => search.delete(key));
  if (pick.crop) {
    search.set('crop', pick.crop);
    search.set('qty', pick.qty);
    if (pick.year !== null) search.set('year', String(pick.year));
    if (pick.source !== 'pam') search.set('source', pick.source);
  }
  const query = search.toString();
  if (query !== current) {
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }
}

/** The Monitor view the pick stands for: municipality level, filled. */
export const cropState = (pick: CropPick): MonitorState => ({
  ...DEFAULT_STATE,
  crop: pick.crop ?? DEFAULT_STATE.crop,
  qty: pick.qty,
  year: pick.year,
  source: pick.source,
  level: 'municipality',
  display: 'fill',
});

export function useCropMap(enabled: boolean, initialSearch: string, uf?: 'SP' | 'MG', motion: YearMotion = STILL) {
  const [raw, setRaw] = useState<CropPick>(() => (enabled ? pickFromSearch(initialSearch) : NONE));
  const [opened, setOpened] = useState(false);
  const requested = enabled && (opened || raw.crop !== null);

  const releases = useReleases(requested);
  const current = requested ? releases.data?.releases.find((r) => r.is_current) : undefined;
  const release = current?.release_id ?? null;
  const preliminaryYears = useMemo(() => current?.preliminary_years ?? [], [current]);
  const crops = useCrops(release);
  const cropList = useMemo(() => crops.data?.crops ?? [], [crops.data]);

  // The state's own years, asked for with the first crop.
  const stateCrops = usePlaceCrops(release, raw.crop ? uf : undefined);
  const here = uf && raw.crop ? stateCrops.data : undefined;
  // Until they are known no map is asked for and no year is written that may have to change.
  const waiting = uf !== undefined && raw.crop !== null && !stateCrops.data && !stateCrops.error;

  // Fit the pick to the release (a year the crop has, no residue where it has none) and to the state.
  const pick: CropPick = useMemo(() => {
    if (!raw.crop || cropList.length === 0) return raw;
    const source = sourceHere(cropState(raw), cropList.find((c) => c.code === raw.crop), preliminaryYears, here);
    const inRelease = resolveState(cropState({ ...raw, source }), cropList, preliminaryYears);
    const fitted = onPlaceYear(inRelease, yearsIn(here, cropList.find((c) => c.code === inRelease.crop), inRelease, preliminaryYears));
    return { crop: fitted.crop, qty: fitted.qty, year: fitted.year, source: fitted.source };
  }, [raw, cropList, preliminaryYears, here]);
  const active = enabled && pick.crop !== null;

  const cropInfo = cropList.find((c) => c.code === pick.crop);
  const years = pick.crop ? yearsIn(here, cropInfo, cropState(pick), preliminaryYears) : [];

  const values = useYearMaps(
    release,
    active && !waiting && pick.year !== null
      ? { crop: pick.crop as string, metric: pick.qty, source: pick.source, year: pick.year, level: 'municipality', uf }
      : null,
    years,
    preliminaryYears,
    motion,
  );

  // The URL mirrors the pick once it is fitted (or cleared).
  useEffect(() => {
    if (!enabled) return;
    if (!pick.crop) writePickUrl(NONE);
    else if (cropList.length > 0 && !waiting) writePickUrl(pick);
  }, [enabled, pick, cropList.length, waiting]);

  const open = useCallback(() => {
    if (enabled) setOpened(true);
  }, [enabled]);
  const update = useCallback(
    (patch: Partial<CropPick>) => {
      if (!enabled) return;
      setOpened(true);
      setRaw((prev) => ({ ...prev, crop: prev.crop ?? DEFAULT_STATE.crop, ...patch }));
    },
    [enabled],
  );
  const clear = useCallback(() => setRaw(NONE), []);
  /** Back and Forward: the pick as that link names it, or none. */
  const restore = useCallback((search: string) => setRaw(pickFromSearch(search)), []);

  return {
    active,
    pick,
    open,
    update,
    clear,
    restore,
    release,
    crops: cropList,
    cropsLoading: requested && !crops.data,
    years,
    preliminaryYears,
    hasResidue: cropInfo?.has_residue ?? false,
    hasSatellite: offersSource('mapbiomas', cropState(pick), cropInfo, preliminaryYears, here),
    /** The two sources share a year on offer, so there is a ratio to paint. */
    hasRatio: offersSource('ratio', cropState(pick), cropInfo, preliminaryYears, here),
    /** The Monitor did not answer; `retry` asks again. */
    error: requested ? (releases.error ?? (crops.data ? null : crops.error) ?? null) : null,
    retry: () => (releases.error ? releases.refetch() : crops.refetch()),
    values,
  };
}

export type CropMapView = ReturnType<typeof useCropMap>;
