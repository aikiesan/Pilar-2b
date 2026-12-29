'use client';

/** Biomethane by origin: a thin bar in the platform's sector colours, and each amount in millions of m³ a year. */
import { useTranslations } from 'next-intl';
import { SPLIT_SECTORS, type SplitSector } from '@/lib/sectorSplit';
import { SOURCE_COLORS } from './magnitudeMarks';
import { useMillions } from './useMillions';

/** A coloured dot naming an origin. */
export function OriginDot({ origin }: { origin: SplitSector }) {
  return <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: SOURCE_COLORS[origin] }} />;
}

export default function OriginBreakdown({ parts, hideEmpty = false }: {
  parts: Record<SplitSector, number>;
  /** Leave out an origin with nothing: Projeto's unchecked ones. */
  hideEmpty?: boolean;
}) {
  const t = useTranslations('Map');
  const millions = useMillions();
  const rows = SPLIT_SECTORS.filter((s) => !hideEmpty || parts[s] > 0);
  const list = rows.map((s) => `${t(`categories.${s}`)} ${millions(parts[s])}`).join(', ');
  return (
    <div className="my-1.5">
      <div role="img" aria-label={t('ranking.split_aria', { list })} className="flex h-2 gap-[2px]">
        {rows.map((s) => parts[s] > 0 && (
          <span key={s} className="block h-full rounded-[1px]" style={{ flexGrow: parts[s], flexBasis: 0, backgroundColor: SOURCE_COLORS[s] }} />
        ))}
      </div>
      <ul className="mt-1.5">
        {rows.map((s) => (
          <li key={s} className="flex min-h-[19px] items-center gap-2">
            <OriginDot origin={s} />
            <span className="flex-1">{t(`categories.${s}`)}</span>
            <span className="tabular-nums">{millions(parts[s])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
