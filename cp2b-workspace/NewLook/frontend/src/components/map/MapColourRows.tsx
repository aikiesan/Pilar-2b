'use client';

/**
 * How the map's classes are coloured: the eight scales as small swatches, with
 * the chosen name beside the title, and the colour-blind switch. While it is on
 * only the safe scales show, held apart (useCvdPalette), so turning it off
 * brings the reader's own scale back.
 */
import { useTranslations } from 'next-intl';
import { CVD_PALETTES, MAP_PALETTES, type CvdPaletteId, type MapPaletteId } from '@/lib/mapMetrics';
import { useCvdPalette } from '@/hooks/useCvdPalette';
import { useMapPalette } from '@/hooks/useMapPalette';
import { Section, SwitchRow } from './panelParts';

const strip = (ramp: readonly string[]) =>
  `linear-gradient(90deg,${ramp.map((c, i) => `${c} ${(i / ramp.length) * 100}% ${((i + 1) / ramp.length) * 100}%`).join(',')})`;

export default function MapColourRows({ daltonic, onToggleDaltonic, own }: {
  daltonic: boolean;
  onToggleDaltonic?: () => void;
  /** The colours the default scale paints with here: the metric's own. */
  own?: { label: string; ramp: readonly string[] };
}) {
  const t = useTranslations('Map');
  const [palette, setPalette] = useMapPalette();
  const [safe, setSafe] = useCvdPalette();
  const name = (id: MapPaletteId | CvdPaletteId) => (id === 'ylgnbu' && own ? own.label : t(`palettes.${id}.label`));
  const swatches = daltonic
    ? Object.values(CVD_PALETTES).map((p) => ({ id: p.id, ramp: p.ramp, on: p.id === safe, pick: () => setSafe(p.id) }))
    : Object.values(MAP_PALETTES).map((p) => ({
        id: p.id, ramp: p.id === 'ylgnbu' && own ? own.ramp : p.ramp, on: p.id === palette, pick: () => setPalette(p.id),
      }));
  return (
    <Section title={t('palettes.heading')} aside={name(daltonic ? safe : palette)}>
      <div role="group" aria-label={t('palettes.heading')} className="grid grid-cols-4 gap-1.5">
        {swatches.map(({ id, ramp, on, pick }) => (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            aria-label={name(id)}
            title={name(id)}
            onClick={pick}
            className={`h-[30px] rounded-[7px] border-2 p-0.5 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terra-600 [@media(pointer:coarse)]:h-11 ${on ? 'border-terra-600' : 'border-transparent hover:border-line-strong'}`}
          >
            <span aria-hidden="true" className="block h-full rounded-[4px] ring-1 ring-ink/15" style={{ backgroundImage: strip(ramp) }} />
          </button>
        ))}
      </div>
      {onToggleDaltonic && (
        <div className="mt-1.5">
          <SwitchRow label={t('daltonic.toggle')} title={t('daltonic.title')} on={daltonic} onToggle={onToggleDaltonic} />
        </div>
      )}
    </Section>
  );
}
