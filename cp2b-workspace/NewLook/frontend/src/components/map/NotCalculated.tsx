'use client';

/**
 * The tabs that read the biogas calculation, in a place that has none yet:
 * one sentence and the way to the Monitor, which works everywhere. Which
 * states have it is one list (BIOGAS_STATES), and a region names its own.
 */
import { useFormatter, useTranslations } from 'next-intl';
import { hasBiogas, isRegion, statesOf, type MapScope } from '@/data/brazilStates';
import { PANEL_BUTTON } from './PotentialPanel';

export default function NotCalculated({ scope, onMonitor }: { scope: MapScope; onMonitor: () => void }) {
  const t = useTranslations('Map.panel');
  const format = useFormatter();
  const done = isRegion(scope) ? statesOf(scope).filter((s) => hasBiogas(s.code)).map((s) => s.nome) : [];
  return (
    <>
      <p>
        {!isRegion(scope)
          ? t('pending_state')
          : done.length > 0
            ? t('pending_region_some', { states: format.list(done) })
            : t('pending_region')}
      </p>
      <button type="button" onClick={onMonitor} className={PANEL_BUTTON}>{t('see_monitor')}</button>
    </>
  );
}
