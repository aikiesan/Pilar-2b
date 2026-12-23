'use client';

/**
 * The Biomass Monitor's controls for the Brazil scope and, while the release is
 * synthetic test data, its banner. From md up DesktopLeftPanel (the same window
 * as SP) shows BrazilNotice above the layers and BrazilLevelControls under them:
 * the crop, quantity and year are in the Biomass Monitor bar. Below md the
 * phones' Filters sheet shows BrazilControls, all of them.
 */
import ControlFields from '@/features/monitor/components/ControlFields';
import StateNote from '@/features/monitor/components/StateNote';
import SyntheticBanner from '@/features/monitor/components/SyntheticBanner';
import type { BrazilView } from './useBrazilView';

const hasFailed = ({ releases, crops }: BrazilView) => Boolean(releases.error || (crops.error && !crops.data));

/** What the reader must see before the layers: the data is synthetic, or the Monitor did not answer. */
export function BrazilNotice({ view }: { view: BrazilView }) {
  const failed = view.releases.error ? view.releases : view.crops;
  return (
    <>
      <SyntheticBanner label={view.label} />
      {hasFailed(view) && <StateNote error={failed.error} onRetry={() => failed.refetch()} />}
    </>
  );
}

/** What the Biomass Monitor bar does not hold: the level, and the preliminary years. */
export function BrazilLevelControls({ view }: { view: BrazilView }) {
  if (hasFailed(view)) return null; // BrazilNotice says it
  if (!view.crops.data) return <StateNote error={null} loading />;
  return (
    <ControlFields
      state={view.state}
      crops={view.crops.data.crops}
      years={view.years}
      preliminaryYears={view.preliminaryYears}
      onChange={view.update}
      hide={['crop', 'quantity', 'year', 'source', 'display']}
    />
  );
}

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
