'use client';

/** The two choices Projeto adds to Reunir: which origins the plant uses, and how much of them it receives. */
import { useTranslations } from 'next-intl';
import { GATHER_TAKES, type GatherTake } from '@/lib/gather';
import { SPLIT_SECTORS, type SplitSector } from '@/lib/sectorSplit';
import { OriginDot } from './OriginBreakdown';
import { CheckRow } from './panelParts';
import { useMillions } from './useMillions';

const FOCUS = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terra-600';

/** A question of the panel, and what its numbers are in. */
export function ChoiceTitle({ children, aside }: { children: string; aside?: string }) {
  return (
    <p className="flex justify-between">
      <span className="font-semibold">{children}</span>
      {aside && <span className="text-ink-muted">{aside}</span>}
    </p>
  );
}

/** A few choices in a row, the chosen one underlined. */
export function ChoiceRow<T extends number>({ label, value, options, text, onChange }: {
  label: string;
  value: T;
  options: readonly T[];
  text: (option: T) => string;
  onChange: (option: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-x-3">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
          className={`h-6 tabular-nums [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 ${FOCUS} ${o === value ? 'font-semibold text-terra-800 shadow-[0_2px_0_rgb(var(--terra))]' : 'text-ink-muted hover:text-ink'}`}
        >
          {text(o)}
        </button>
      ))}
    </div>
  );
}

export interface PlantChoicesProps {
  /** What is there from each origin, m³ a year, whatever is chosen; null before the plant is placed. */
  amounts: Record<SplitSector, number> | null;
  sources: readonly SplitSector[];
  onSources: (sources: SplitSector[]) => void;
  take: GatherTake;
  onTake: (take: GatherTake) => void;
}

export default function PlantChoices({ amounts, sources, onSources, take, onTake }: PlantChoicesProps) {
  const t = useTranslations('Map.project');
  const tm = useTranslations('Map');
  const millions = useMillions();
  return (
    <>
      <div className="mt-3">
        <ChoiceTitle aside={amounts ? tm('ranking.unit') : undefined}>{t('use')}</ChoiceTitle>
        <div role="group" aria-label={t('use')}>
          {SPLIT_SECTORS.map((s) => (
            <CheckRow
              key={s}
              label={tm(`categories.${s}`)}
              on={sources.includes(s)}
              // In the platform's order, whatever the order of the clicks.
              onToggle={() => onSources(SPLIT_SECTORS.filter((o) => (o === s ? !sources.includes(s) : sources.includes(o))))}
              symbol={<OriginDot origin={s} />}
              count={amounts ? millions(amounts[s]) : undefined}
            />
          ))}
        </div>
      </div>
      <div className="mt-3">
        <ChoiceTitle>{t('take')}</ChoiceTitle>
        <ChoiceRow label={t('take')} value={take} options={GATHER_TAKES} onChange={onTake} text={(o) => (o === 100 ? t('take_all') : t('take_percent', { percent: o }))} />
        <p className="mt-0.5 text-ink-muted">{t('take_note')}</p>
      </div>
    </>
  );
}
