'use client';

/** The two choices Projeto adds to Reunir: which origins the plant uses, and how much of them it receives. */
import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Beef, Building2, Check, Wheat, type LucideIcon } from 'lucide-react';
import { GATHER_TAKES, type GatherTake } from '@/lib/gather';
import { SPLIT_SECTORS, type SplitSector } from '@/lib/sectorSplit';
import { ChoiceButtons, IconTile, Section, choiceLook, type Hue } from './panelParts';
import { useMillions } from './useMillions';

const ORIGINS: Record<SplitSector, { icon: LucideIcon; hue: Hue }> = {
  agricultural: { icon: Wheat, hue: 'lime' },
  livestock: { icon: Beef, hue: 'brown' },
  urban: { icon: Building2, hue: 'blue' },
};

/** A tank filled up to the share. */
function Tank({ share }: { share: number }) {
  return (
    <span aria-hidden="true" className="flex h-10 w-[34px] items-end overflow-hidden rounded-md border-[1.5px] border-terra-600 bg-paper">
      <span className="block w-full bg-terra-400" style={{ height: `${share}%` }} />
    </span>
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

export default function PlantChoices({ amounts, sources, onSources, take, onTake, numbered = false }: PlantChoicesProps & {
  /** Projeto's third and fourth steps. */
  numbered?: boolean;
}) {
  const t = useTranslations('Map.project');
  const tm = useTranslations('Map');
  const millions = useMillions();
  const id = useId();
  return (
    <>
      <Section step={numbered ? 3 : undefined} title={t('use')} aside={amounts ? tm('ranking.unit') : t('any')}>
        <div role="group" aria-label={t('use')} className="grid grid-cols-3 gap-2">
          {SPLIT_SECTORS.map((s) => {
            const on = sources.includes(s);
            return (
              <button
                key={s}
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-labelledby={`${id}-${s}`}
                aria-describedby={amounts ? `${id}-${s}-amount` : undefined}
                // In the platform's order, whatever the order of the clicks.
                onClick={() => onSources(SPLIT_SECTORS.filter((o) => (o === s ? !on : sources.includes(o))))}
                className={`relative flex flex-col items-center gap-1 rounded-[10px] border py-2 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terra-600 ${choiceLook(on)}`}
              >
                <IconTile {...ORIGINS[s]} />
                <span id={`${id}-${s}`}>{tm(`categories.${s}`)}</span>
                {amounts && <span id={`${id}-${s}-amount`} className="font-normal tabular-nums text-ink-muted">{millions(amounts[s])}</span>}
                {on && <Check aria-hidden="true" className="absolute right-1 top-1 h-3.5 w-3.5 text-terra-600" strokeWidth={2.5} />}
              </button>
            );
          })}
        </div>
      </Section>
      <Section step={numbered ? 4 : undefined} title={t('take')}>
        <ChoiceButtons
          look="tall"
          columns="grid-cols-3"
          label={t('take')}
          value={String(take)}
          onChange={(value) => onTake(Number(value) as GatherTake)}
          options={GATHER_TAKES.map((o) => ({
            value: String(o), label: o === 100 ? t('take_all') : t('take_percent', { percent: o }), icon: <Tank share={o} />,
          }))}
        />
        <p className="mt-1.5 text-xs text-ink-muted">{t('take_note')}</p>
      </Section>
    </>
  );
}
