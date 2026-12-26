'use client';

/**
 * The names of the country's 5.571 municipalities, for the place search: the
 * Monitor's own list of areas, asked for only when the reader comes to the
 * search. Where it is not on offer or does not answer, the municipalities the
 * map already has stand in.
 */
import { useMemo } from 'react';
import { useAreas, useReleases } from '@/features/monitor/api/queries';
import type { PlaceMunicipality } from '@/lib/placeSearch';

export function usePlaceNames(on: boolean, fallback: readonly PlaceMunicipality[]) {
  const releases = useReleases(on);
  const release = (on && releases.data?.releases.find((r) => r.is_current)?.release_id) || null;
  const areas = useAreas(release, 'municipality');
  const failed = Boolean(releases.error || areas.error);
  const list = useMemo<readonly PlaceMunicipality[]>(
    () => areas.data?.areas.map(({ code, name }) => ({ code, name: name ?? code })) ?? fallback,
    [areas.data, fallback],
  );
  return { list, loading: on && !areas.data && !failed, failed: failed && list.length === 0 };
}
