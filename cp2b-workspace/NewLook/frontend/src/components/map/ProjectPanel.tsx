'use client';

/**
 * The Projeto tab: one plant, where it is, how far it collects, what it uses
 * and how much of it. It is the Reunir tool (lib/gather) with its controls at
 * the left and its answer in the card (ProjectCard); who may use it is the
 * tool's own rule (useMapToolAccess). Truck reach starts only from its mapped
 * sites, so this tab links to it and promises no route from here.
 */
import { useTranslations } from 'next-intl';
import { Gauge, MapPin, Radius, Truck, Wheat, type LucideIcon } from 'lucide-react';
import { Link } from '@/navigation';
import { loginHref } from '@/lib/authRedirect';
import { GATHER_RADII, type GatherRadius } from '@/lib/gather';
import type { MapToolAccess } from '@/lib/mapToolAccess';
import { currentMapSearch, parseMapToolParams, writeMapToolParams } from '@/lib/mapTools';
import { ChoiceButtons, IconTile, Section } from './panelParts';
import PlantChoices, { type PlantChoicesProps } from './PlantChoices';
import { PANEL_BUTTON, PANEL_LINK } from './PotentialPanel';

const ACCOUNT_LINK =
  'flex min-h-10 items-center justify-center rounded-lg font-semibold focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11';

/** The three reaches as circles that grow with the radius. */
function Reach({ radius }: { radius: GatherRadius }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className="h-9 w-9 text-terra-600">
      <circle cx="18" cy="18" r={5 + radius / 9} fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="18" cy="18" r="2" fill="currentColor" />
    </svg>
  );
}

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
    const steps: readonly { icon: LucideIcon; title: string; about: string }[] = [
      { icon: MapPin, title: t('place'), about: t('steps.place') },
      { icon: Radius, title: t('reach'), about: t('steps.reach') },
      { icon: Wheat, title: t('use'), about: t('steps.use') },
      { icon: Gauge, title: t('steps.result_title'), about: t('steps.result') },
    ];
    return (
      <>
        <ol className="-mt-3">
          {steps.map(({ icon, title, about }, i) => (
            <li key={title} className="flex items-center gap-3 border-b border-line py-3">
              <IconTile icon={icon} hue="pale" size="lg" />
              <span>
                <strong className="block text-sm font-semibold">{`${i + 1}. ${title}`}</strong>
                <span className="text-ink-muted">{about}</span>
              </span>
            </li>
          ))}
        </ol>
        {access === 'sign_in' ? (
          <>
            <p className="mb-2.5 mt-4">{t('sign_in_line')}</p>
            <Link href={loginHref(next)} className={`${ACCOUNT_LINK} bg-terra-600 text-white hover:bg-terra-800`}>{tm('gather.sign_in')}</Link>
            <Link href="/register" className={`${ACCOUNT_LINK} mt-2 border border-gray-300 text-ink hover:bg-paper-sunken`}>{t('ask_access')}</Link>
          </>
        ) : (
          <>
            <p className="mt-4 font-semibold">{tm('mapTools.pending_title')}</p>
            <p className="text-ink-muted">{tm('mapTools.pending_body')}</p>
          </>
        )}
      </>
    );
  }
  return (
    <>
      {noBiomethane && <p className="mb-3">{t('mg')}</p>}
      <Section step={1} title={t('place')}>
        <div className="flex items-center gap-2.5 rounded-[10px] border border-dashed border-line-strong bg-paper-sunken p-2.5">
          <IconTile icon={MapPin} hue="pale" />
          <div aria-live="polite" className="min-w-0">
            {place && <p className="font-semibold">{place}</p>}
            <p className={place ? 'text-ink-muted' : ''}>{place ? t('move') : t('click')}</p>
          </div>
        </div>
      </Section>
      <Section step={2} title={t('reach')} aside={t('straight')}>
        <ChoiceButtons
          look="tall"
          columns="grid-cols-3"
          label={t('reach')}
          value={String(radius)}
          onChange={(value) => onRadius(Number(value) as GatherRadius)}
          options={GATHER_RADII.map((r) => ({ value: String(r), label: tm('gather.radius_option', { radius: r }), icon: <Reach radius={r} /> }))}
        />
      </Section>
      <PlantChoices {...choices} numbered />
      <p className="mt-4 flex gap-2 border-t border-line pt-3 text-ink-muted">
        <Truck className="h-[18px] w-[18px] shrink-0" strokeWidth={1.7} aria-hidden="true" />
        <span>
          {t('road')}{' '}
          <button type="button" onClick={onTruck} aria-label={`${t('road_open')}: ${tm('mapTools.items.truck.name')}`} className={PANEL_LINK}>{t('road_open')}</button>
        </span>
      </p>
    </>
  );
}
