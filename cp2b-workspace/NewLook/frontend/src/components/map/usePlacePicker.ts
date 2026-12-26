'use client';

/**
 * What the place control knows, in the header (PlaceBar) and on phones
 * (PlaceSheet): the names of the places, what each step offers, and what a
 * typed text finds. The place itself is the map's: a choice goes up at once.
 */
import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  BIOGAS_STATES, BRAZIL_REGIONS, BRAZIL_STATES, getState, hasBiogas, inScope, isRegion, municipalitiesIn, regionOf, SCOPE_BRAZIL, statesOf,
  type MapScope, type RegionId,
} from '@/data/brazilStates';
import { useFormat } from '@/hooks/useFormat';
import { searchPlaces, type PlaceMunicipality } from '@/lib/placeSearch';
import { usePlaceNames } from './usePlaceNames';

export interface PlacePickerProps {
  scope: MapScope;
  /** The municipality the map has picked, from here or from a click. */
  picked: PlaceMunicipality | null;
  /** The Monitor is on: every place can be opened. Without it, only the states with a biogas map. */
  monitor: boolean;
  /** The municipalities already on the map, for when the national list is not to be had. */
  fallback: readonly PlaceMunicipality[];
  onScope: (scope: MapScope) => void;
  onMunicipality: (code: string) => void;
  onClear: () => void;
}

export interface PlaceOption {
  key: string;
  name: string;
  /** At the right: how many municipalities, or what kind of place it is. */
  note?: string;
  /** The biogas potential is calculated there. */
  dot?: boolean;
  /** What a screen reader hears, where the text alone does not say it. */
  label?: string;
  selected: boolean;
  pick: () => void;
}

/** As many of each kind as the menu has room for without a scroll. */
export const MAX_FOUND = 9;

export function usePlacePicker({ scope, picked, monitor, fallback, onScope, onMunicipality }: PlacePickerProps, wanted: boolean, maxCities = MAX_FOUND) {
  const t = useTranslations('Map.place');
  const format = useFormat();
  const names = usePlaceNames(wanted && monitor, fallback);
  const [query, setQueryText] = useState('');
  const [active, setActive] = useState(0);
  const setQuery = useCallback((text: string) => {
    setQueryText(text);
    setActive(0);
  }, []);

  const region = regionOf(scope);
  const state = getState(scope);
  const nameOf = (place: MapScope) => (place === SCOPE_BRAZIL ? t('country') : isRegion(place) ? t(`regions.${place}`) : getState(place)?.nome ?? '');
  const count = (place: MapScope) => format.number(municipalitiesIn(place));
  const marked = (name: string, place: MapScope) => (hasBiogas(place) ? { dot: true, label: `${name}, ${t('with_biogas')}` } : {});

  // The path: the municipality is named with its state wherever the state is not in the path itself.
  const sigla = picked ? getState(picked.code.slice(0, 2))?.sigla ?? '' : '';
  const here = picked && inScope(scope, picked.code) ? picked : null;
  const last = here ? (state ? here.name : `${here.name}, ${sigla}`) : null;
  const path = [
    ...(monitor ? [t('country'), ...(region ? [t(`regions.${region.id}`)] : [])] : []),
    ...(state ? [last ? state.sigla : state.nome] : []),
    ...(last ? [last] : []),
  ];
  const place = here ? `${here.name}, ${sigla}` : nameOf(scope);

  const option = (place: MapScope, name: string): PlaceOption => ({
    key: place, name, note: count(place), ...marked(name, place), selected: scope === place && !here, pick: () => onScope(place),
  });
  const regions: PlaceOption[] = [
    { ...option(SCOPE_BRAZIL, t('whole_country')), selected: scope === SCOPE_BRAZIL },
    ...BRAZIL_REGIONS.map((r) => ({ ...option(r.id, t(`regions.${r.id}`)), selected: region?.id === r.id })),
  ];
  const onOffer = monitor ? statesOf(region?.id ?? SCOPE_BRAZIL) : statesOf(SCOPE_BRAZIL).filter((s) => BIOGAS_STATES.includes(s.code));
  const states: PlaceOption[] = onOffer.map((s) => ({ ...option(s.code, s.nome), selected: scope === s.code }));
  /** Brasil's states by their letters, in the letters' order. */
  const letters: PlaceOption[] = [...BRAZIL_STATES]
    .sort((a, b) => a.sigla.localeCompare(b.sigla))
    .map((s) => ({ ...option(s.code, s.sigla), label: [s.sigla, s.nome, ...(hasBiogas(s.code) ? [t('with_biogas')] : [])].join(', ') }));
  const wholeRegion: PlaceOption | null = monitor && region ? { ...option(region.id, t('whole_region')), selected: scope === region.id } : null;
  const municipalities: PlaceOption[] = useMemo(
    () =>
      state
        ? names.list
            .filter((m) => m.code.startsWith(state.code))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
            .map((m) => ({ key: m.code, name: m.name, selected: here?.code === m.code, pick: () => onMunicipality(m.code) }))
        : [],
    [state, names.list, here?.code, onMunicipality],
  );
  const wholeState: PlaceOption | null = state
    ? { key: state.code, name: t('whole_state'), note: count(state.code), selected: !here, pick: () => onScope(state.code) }
    : null;

  const searching = query.trim() !== '';
  const found = useMemo(() => {
    const regionNames = Object.fromEntries(BRAZIL_REGIONS.map((r) => [r.id, t(`regions.${r.id}`)])) as Record<RegionId, string>;
    const all = searchPlaces(searching ? query : '', names.list, { country: t('country'), regions: regionNames }, monitor ? undefined : BIOGAS_STATES);
    return { ...all, municipalities: monitor ? all.municipalities : all.municipalities.filter((m) => hasBiogas(m.code.slice(0, 2))) };
  }, [searching, query, names.list, t, monitor]);
  const foundPlaces: PlaceOption[] = found.places.slice(0, MAX_FOUND).map(({ kind, scope: to }) => ({
    key: to, name: nameOf(to), note: t(`kinds.${kind}`), ...marked(`${nameOf(to)}, ${t(`kinds.${kind}`)}`, to), selected: false, pick: () => onScope(to),
  }));
  const foundCities: PlaceOption[] = found.municipalities.slice(0, maxCities).map((m) => ({
    key: m.code, name: m.name, note: getState(m.code.slice(0, 2))?.nome, selected: false, pick: () => onMunicipality(m.code),
  }));
  const total = found.municipalities.length;
  const results = [...foundPlaces, ...foundCities];
  // Said in place of the municipalities, or of everything when nothing was found.
  const status = !searching
    ? ''
    : names.loading
      ? t('loading')
      : names.failed
        ? t('failed')
        : results.length === 0
          ? t('none')
          : '';

  return {
    path, place, region, state, regions, states, letters, wholeRegion, municipalities, wholeState,
    names, query, setQuery, searching, active: Math.min(active, Math.max(results.length - 1, 0)), setActive,
    results, foundPlaces, foundCities, status,
    citiesTitle: total > foundCities.length ? t('municipalities_of', { shown: foundCities.length, total: format.number(total) }) : t('municipalities'),
  };
}
export type PlacePicker = ReturnType<typeof usePlacePicker>;
