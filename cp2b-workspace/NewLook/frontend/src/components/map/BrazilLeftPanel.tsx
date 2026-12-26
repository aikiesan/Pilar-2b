'use client';

/**
 * The Biomass Monitor's controls for the Brazil scope and, while the release is
 * synthetic test data, its banner. From md up the docked panel's Monitor tab
 * (MonitorPanel) holds the controls and shows BrazilNotice above them. Below md
 * the phones' Filters sheet shows BrazilControls.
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

/** `whole`: the country, which has levels to choose; a state or region is always seen by municipality. */
export function BrazilControls({ view, missingCrops, whole = true }: {
  view: BrazilView;
  missingCrops?: { codes: ReadonlySet<string>; why: string };
  whole?: boolean;
}) {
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
          hide={whole ? ['source', 'display'] : ['source', 'display', 'level']}
          missingCrops={missingCrops}
        />
      ) : (
        <StateNote error={crops.error} loading={!crops.error} onRetry={() => crops.refetch()} />
      )}
    </div>
  );
}
