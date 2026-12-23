'use client';

/**
 * The Projeto tab: one plant, where it is, how far it collects, what it uses
 * and how much of it. It is the Reunir tool (lib/gather) with its controls at
 * the left and its answer in the card (ProjectCard); who may use it is the
 * tool's own rule (useMapToolAccess). Truck reach starts only from its mapped
 * sites, so this tab links to it and promises no route from here.
 */
import { useTranslations } from 'next-intl';
import { Truck } from 'lucide-react';
import { Link } from '@/navigation';
import { loginHref } from '@/lib/authRedirect';
import { GATHER_RADII, type GatherRadius } from '@/lib/gather';
import type { MapToolAccess } from '@/lib/mapToolAccess';
import { currentMapSearch, parseMapToolParams, writeMapToolParams } from '@/lib/mapTools';
import { CARD_PRIMARY } from './cardParts';
import { HAIRLINE } from './panelParts';
import PlantChoices, { ChoiceRow, ChoiceTitle, type PlantChoicesProps } from './PlantChoices';
import { PANEL_BUTTON } from './PotentialPanel';

export interface ProjectPanelProps extends PlantChoicesProps {
  access: MapToolAccess;
  /** Brasil: a plant is placed in São Paulo or Minas Gerais. */
  national?: boolean;
  /** The state in view has no biomethane of its own yet. */
  noBiomethane?: boolean;
  /** "Campinas, SP"; null before the plant is placed. */
  place: string | null;
  radius: GatherRadius;
  onRadius: (radius: GatherRadius) => void;
  onTruck: () => void;
  onJump: () => void;
}

export default function ProjectPanel({ access, national = false, noBiomethane = false, place, radius, onRadius, onTruck, onJump, ...choices }: ProjectPanelProps) {
  const t = useTranslations('Map.project');
  const tm = useTranslations('Map');

  if (national) {
    return (
      <>
        <p>{t('brazil')}</p>
        <button type="button" onClick={onJump} className={PANEL_BUTTON}>{tm('panel.see_sp')}</button>
      </>
    );
  }
  // Not known yet: nothing that belongs to an account, the truck sites least of all.
  if (access === 'loading') {
    return (
      <>
        <p>{t('about')}</p>
        <p role="status" className="mt-2 text-ink-muted">{tm('card.loading')}</p>
      </>
    );
  }
  if (access === 'sign_in' || access === 'pending') {
    // Back from sign-in to the same plant and choices.
    const search = currentMapSearch();
    const next = `/map?${writeMapToolParams(search, { tool: 'gather', gather: parseMapToolParams(search).gather })}`;
    return (
      <>
        <p>{t('about')}</p>
        {access === 'sign_in' ? (
          <>
            <p className="mb-2 mt-2 text-ink-muted">{tm('gather.signed_out_body')}</p>
            <Link href={loginHref(next)} className={CARD_PRIMARY}>{tm('gather.sign_in')}</Link>
          </>
        ) : (
          <>
            <p className="mt-2 font-semibold">{tm('mapTools.pending_title')}</p>
            <p className="text-ink-muted">{tm('mapTools.pending_body')}</p>
          </>
        )}
      </>
    );
  }
  return (
    <div>
      {noBiomethane && <p className="mb-2">{t('mg')}</p>}
      <ChoiceTitle>{t('place')}</ChoiceTitle>
      <div aria-live="polite">
        {place && <p>{place}</p>}
        <p className="text-ink-muted">{place ? t('move') : t('click')}</p>
      </div>
      <div className="mt-3">
        <ChoiceTitle aside={t('straight')}>{t('reach')}</ChoiceTitle>
        <ChoiceRow label={t('reach')} value={radius} options={GATHER_RADII} onChange={onRadius} text={(r) => tm('gather.radius_option', { radius: r })} />
      </div>
      <PlantChoices {...choices} />
      <hr className={HAIRLINE} />
      <p className="flex gap-2 text-ink-muted">
        <Truck className="h-4 w-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
        <span>
          {t('road')}{' '}
          <button type="button" onClick={onTruck} aria-label={`${t('road_open')}: ${tm('mapTools.items.truck.name')}`} className="font-semibold text-terra-800 underline underline-offset-2 hover:text-ink focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11">{t('road_open')}</button>
        </span>
      </p>
    </div>
  );
}
