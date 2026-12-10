'use client';

/**
 * The Biomass Monitor's view controls (ControlFields) for the Brazil scope and,
 * while the release is synthetic test data, its banner. From md up they sit in
 * DesktopLeftPanel's "O mapa mostra" (the same window as SP); below md the
 * phones' Filters sheet shows them. Only one of the two is on the page at a
 * time, so the controls' ids stay unique.
 */
import ControlFields from '@/features/monitor/components/ControlFields';
import StateNote from '@/features/monitor/components/StateNote';
import SyntheticBanner from '@/features/monitor/components/SyntheticBanner';
import type { BrazilView } from './useBrazilView';

export function BrazilControls({ view }: { view: BrazilView }) {
  const { releases, crops } = view;
  return (
    <div className="flex flex-col gap-3">
      <SyntheticBanner label={view.label} />
      {releases.error ? (
        <StateNote error={releases.error} onRetry={() => releases.refetch()} />
      ) : crops.data ? (
        <ControlFields
          state={view.state}
          crops={crops.data.crops}
          years={view.years}
          preliminaryYears={view.preliminaryYears}
          onChange={view.update}
          // /map paints PAM, filled (the Biomass Monitor bar's view); the Monitor page keeps both.
          hide={['source', 'display']}
        />
      ) : (
        <StateNote error={crops.error} loading={!crops.error} onRetry={() => crops.refetch()} />
      )}
    </div>
  );
}
