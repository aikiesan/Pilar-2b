'use client';

/** How the map's classes are coloured: the ramp and the colour-blind safe switch. They style Potencial and the Monitor alike, so both tabs end with them. */
import { useTranslations } from 'next-intl';
import { MAP_PALETTES } from '@/lib/mapMetrics';
import { useMapPalette } from '@/hooks/useMapPalette';
import { CheckRow, ValueSelect } from './panelParts';

export default function MapColourRows({ daltonic, onToggleDaltonic }: { daltonic: boolean; onToggleDaltonic?: () => void }) {
  const t = useTranslations('Map');
  const [palette, setPalette] = useMapPalette();
  return (
    <>
      <ValueSelect
        label={t('panel.scale')}
        value={palette}
        onChange={setPalette}
        options={Object.values(MAP_PALETTES).map((p) => ({ value: p.id, label: t(`palettes.${p.id}.label`) }))}
      />
      {onToggleDaltonic && (
        <CheckRow label={t('daltonic.toggle')} title={t('daltonic.title')} on={daltonic} onToggle={onToggleDaltonic} />
      )}
    </>
  );
}
