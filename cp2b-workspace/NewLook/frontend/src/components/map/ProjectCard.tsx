'use client';

/** Projeto's answer: what the plant at this point would receive, and where from. */
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { useFormat } from '@/hooks/useFormat';
import { averageMw, type GatherRadius, type GatherResult } from '@/lib/gather';
import { kmDecimals } from '@/lib/compare';
import { CARD_PRIMARY, CardRow, MapCard } from './cardParts';
import OriginBreakdown from './OriginBreakdown';
import { useMillions } from './useMillions';

/** How many contributors the card names. */
const TOP = 4;

export interface ProjectCardProps {
  /** The municipality the plant is in. */
  place: string | null;
  radius: GatherRadius;
  /** The catchment under the reader's choices (narrowGather). */
  plan: GatherResult;
  /** From the municipality's centre to the nearest pipeline, km; undefined while it loads. */
  pipelineKm: number | null | undefined;
  /** The calculator opened on the municipality; null where it takes none. */
  calculatorHref: string | null;
  onClose: () => void;
}

export default function ProjectCard({ place, radius, plan, pipelineKm, calculatorHref, onClose }: ProjectCardProps) {
  const t = useTranslations('Map.project');
  const tr = useTranslations('Map.ranking');
  const tc = useTranslations('Map.card');
  const tg = useTranslations('Map.gather');
  const format = useFormat();
  const millions = useMillions();
  const count = { count: plan.members.length, radius };
  const within = count.count === 0 ? t('within_none', { radius }) : plan.crossesBorder ? t('within_both', count) : plan.members[0]?.code.startsWith('31') ? t('within_mg', count) : t('within_sp', count);
  const mw = averageMw(plan.total);
  return (
    <MapCard title={place ? t('title', { place }) : t('title_point')} closeLabel={t('close')} onClose={onClose} testId="project-card">
      <p className="text-ink-muted">{within}</p>
      {plan.withoutData > 0 && <p className="text-ink-muted">{t('counted', { count: plan.members.length - plan.withoutData, without: plan.withoutData })}</p>}
      {plan.total === 0 ? (
        <p className="mt-1">{t('empty', { radius })}</p>
      ) : (
        <>
          <p>
            <span className="text-[17px] font-semibold leading-[22px] tabular-nums">
              {format.compact(plan.total, plan.total >= 1e6 && plan.total < 99.95e6 ? { decimals: 1 } : undefined)}
            </span>{' '}
            {tr('per_year')}
          </p>
          <p>{t('power', { mw: format.number(mw, { decimals: 1 }) })}</p>
          <OriginBreakdown parts={plan.bySource} hideEmpty />
          {plan.bySource.unsplit > 0 && (
            <dl><CardRow label={tg('unsplit')}>{millions(plan.bySource.unsplit)}</CardRow></dl>
          )}
        </>
      )}
      {place && (
        <dl className="mt-1.5 border-t border-line pt-1.5">
          <CardRow label={t('pipeline', { place })}>
            {pipelineKm === undefined ? tc('loading') : pipelineKm === null ? tr('no_data') : tr('km', { km: format.number(pipelineKm, { decimals: kmDecimals(pipelineKm) }) })}
          </CardRow>
        </dl>
      )}
      {plan.top.length > 0 && (
        <>
          <h3 id="project-top" className="mt-1.5 text-ink-muted">{t('top')}</h3>
          <ol aria-labelledby="project-top">
            {plan.top.slice(0, TOP).map((m) => (
              <li key={m.code} className="flex min-h-[19px] items-center justify-between gap-2">
                <span className="min-w-0 truncate">{m.name}</span>
                <span className="tabular-nums">{millions(m.amount)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {calculatorHref && (
        <>
          <Link href={calculatorHref} className={`mt-2 ${CARD_PRIMARY}`}>{t('calculator')}</Link>
          <p className="mt-1 leading-tight text-ink-muted">{t('calculator_note')}</p>
        </>
      )}
    </MapCard>
  );
}
