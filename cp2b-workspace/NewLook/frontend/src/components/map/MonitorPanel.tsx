'use client';

/**
 * The Monitor tab: what biomass the map paints and how, in every scope, in
 * three steps. The sector, one open at a time; its products, one without data
 * here in sight and off, with the reason; and, once a product is chosen, its
 * years: the quantity, the value or its change, the place's total and the bars,
 * and in Brasil the division. Nothing is chosen for the reader.
 *
 * No state of its own but the open sector: the caller binds it to the scope
 * (useCropMap and useFeedstockView in SP and MG, useBrazilView in Brasil).
 */
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Beef, Building2, ChevronLeft, ChevronRight, Fish, Trees, Wheat, type LucideIcon } from 'lucide-react';
import { isRegion } from '@/data/brazilStates';
import { useEmptyFeedstocks } from '@/features/monitor/api/queries';
import type { MapLevel, MapSource, Metric } from '@/features/monitor/api/types';
import { cropKey } from '@/features/monitor/lib/keys';
import { FEEDSTOCK_GROUPS, feedstockGroup, feedstockUnit, isFeedstock, type FeedstockGroup, type FeedstockVariable } from '@/lib/feedstock';
import { ChoiceButtons, InfoNote, RadioRows, RowButton, Section, SwitchRow, type Choice, type Hue } from './panelParts';
import MonitorTotal from './MonitorTotal';
import { AREA_SOURCES, WHY_OFF } from './MonitorControls';
import MonitorLink from './MonitorLink';
import { PANEL_LINK } from './PotentialPanel';
import type { CropPick } from './useCropMap';
import type { FeedstockOff, FeedstockPick } from './useFeedstockView';
import type { MonitorYears } from './useMonitorYears';
import YearBars, { BarsPicture } from './YearBars';

type Sector = 'crops' | FeedstockGroup;
const SECTORS: readonly { key: Sector; icon: LucideIcon; hue: Hue }[] = [
  { key: 'crops', icon: Wheat, hue: 'lime' },
  { key: 'herds', icon: Beef, hue: 'brown' },
  { key: 'urban', icon: Building2, hue: 'blue' },
  { key: 'aquaculture', icon: Fish, hue: 'teal' },
  { key: 'forest', icon: Trees, hue: 'green' },
];
/** The one sector whose variables a whole state can lack: asked when opened, so no other sector costs a request. */
const CHECKED = 'aquaculture';
const QUANTITIES: readonly Metric[] = ['area', 'production', 'residue'];
const LEVELS: readonly MapLevel[] = ['municipality', 'rgint', 'uf'];

export interface MonitorPanelProps {
  /** The state ("PR") or region ("sul") in view; undefined in Brasil. */
  uf?: string;
  /** The scope's name ("São Paulo"). */
  place: string;
  crops: Array<{ code: string; has_residue: boolean }>;
  /** Crops without a value in the place: in the list, off. */
  missingCrops?: ReadonlySet<string>;
  pick: CropPick;
  years: number[];
  preliminaryYears: number[];
  /** The satellite counts the picked crop's area. */
  hasSatellite: boolean;
  /** Its two sources share a year. */
  hasRatio?: boolean;
  /** The same view on the Monitor's own page; none for what that page does not have. */
  monitorHref?: string;
  loading?: boolean;
  onChange: (patch: Partial<CropPick>) => void;
  feed: {
    pick: FeedstockPick;
    years: number[];
    off: Partial<Record<FeedstockVariable, FeedstockOff>>;
    onChange: (patch: Partial<FeedstockPick>) => void;
  };
  /** Brasil: what the country is divided by. */
  level?: { value: MapLevel; onChange: (level: MapLevel) => void };
  /** Brasil: the preliminary years, shown or not. */
  prelim?: { on: boolean; onToggle: () => void };
  /** The painted view was answered, with no positive value in the scope. */
  empty?: boolean;
  /** SP and MG, while the Monitor paints: back to the biogas potential. */
  onBack?: () => void;
  /** Above everything: synthetic data, or a request that failed. */
  notice?: ReactNode;
  /** The painted view's totals and years, and what the reader does with them. */
  time?: {
    info: MonitorYears;
    change: boolean;
    onChangeMode: (change: boolean) => void;
    playing: boolean;
    onPlay: (playing: boolean) => void;
  };
}

/** The year between two arrows, where there are no totals to draw bars with (planted forest). */
function YearRow({ years, value, preliminary, onChange }: { years: number[]; value: number | null; preliminary: number[]; onChange: (year: number) => void }) {
  const t = useTranslations('monitor.controls');
  const at = value === null ? -1 : years.indexOf(value);
  const arrow =
    'grid h-7 w-7 place-items-center rounded text-ink-muted enabled:hover:bg-paper-sunken enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';
  return (
    <div className="flex min-h-8 items-center">
      <span aria-hidden="true" className="mr-2 text-ink-muted">{t('year')}</span>
      <button type="button" className={arrow} aria-label={t('year_prev')} disabled={at <= 0} onClick={() => onChange(years[at - 1])}>
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <output aria-live="polite" className="min-w-9 px-1 text-center font-medium tabular-nums text-ink">
        {value === null ? '' : preliminary.includes(value) ? t('year_preliminary', { year: value }) : value}
      </output>
      <button type="button" className={arrow} aria-label={t('year_next')} disabled={at < 0 || at >= years.length - 1} onClick={() => onChange(years[at + 1])}>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export default function MonitorPanel({
  uf, place, crops, missingCrops, pick, years, preliminaryYears, hasSatellite, hasRatio = true, monitorHref, loading = false, onChange, feed,
  level, prelim, empty = false, onBack, notice, time,
}: MonitorPanelProps) {
  const t = useTranslations('Map.monitor_bar');
  const tp = useTranslations('Map.panel');
  const tm = useTranslations('monitor');
  const ty = useTranslations('Map.years');
  const variable = feed.pick.variable;
  const paintedSector: Sector | null = variable ? feedstockGroup(variable) : pick.crop ? 'crops' : null;
  const [opened, setOpened] = useState<Sector | null>(paintedSector ?? 'crops');
  // A link or a cleared pick moves the painted sector from outside: the list follows it.
  const [seen, setSeen] = useState(paintedSector);
  if (seen !== paintedSector) {
    setSeen(paintedSector);
    if (paintedSector) setOpened(paintedSector);
  }
  const empties = useEmptyFeedstocks(uf && opened === CHECKED ? FEEDSTOCK_GROUPS[CHECKED] : [], uf);

  const cropLabel = (code: string) => (tm.has(`crops.${cropKey(code)}`) ? tm(`crops.${cropKey(code)}`) : code);
  const noneHere = !uf ? undefined : isRegion(uf) ? tp('none_in_region') : tp('none_in', { uf });
  const whyOff = (v: FeedstockVariable): string | undefined => {
    const off = feed.off[v];
    if (off) return tp(WHY_OFF[off]);
    return empties.has(v) ? noneHere : undefined;
  };
  const optionsOf = (sector: Sector): Choice<string>[] =>
    sector === 'crops'
      ? crops.map((c) => ({ value: c.code, label: cropLabel(c.code), off: missingCrops?.has(c.code) ? noneHere : undefined }))
      : FEEDSTOCK_GROUPS[sector].map((v) => ({ value: v, label: t(`feedstock.${v}`), off: whyOff(v) }));
  const choose = (value: string) => (isFeedstock(value) ? feed.onChange({ variable: value, year: null }) : onChange({ crop: value }));

  const picked = variable ?? pick.crop;
  const pickedLabel = variable ? t(`feedstock.${variable}`) : pick.crop ? cropLabel(pick.crop) : null;
  const changing = Boolean(time?.change && time.info.span);
  const setYear = (year: number) => (variable ? feed.onChange({ year }) : onChange({ year }));
  // "hectares de soja": inside a sentence the name starts small.
  const inWords = (name: string) => name.charAt(0).toLocaleLowerCase() + name.slice(1);
  const hasResidue = crops.find((c) => c.code === pick.crop)?.has_residue ?? false;

  const openOptions = opened ? optionsOf(opened) : [];
  const rangeYears = changing && time?.info.span ? time.info.span : null;

  return (
    <>
      {notice}
      <div data-tour="map-themes">
        <Section title={t('step_sector')}>
          <div className="space-y-1.5">
            {SECTORS.map(({ key, icon, hue }) => {
              const count = optionsOf(key).length;
              return (
                <RowButton
                  key={key}
                  icon={icon}
                  hue={hue}
                  label={t(`sectors.${key}`)}
                  aside={key === paintedSector ? pickedLabel : count > 0 ? count : undefined}
                  expanded={opened === key}
                  onClick={() => setOpened(opened === key ? null : key)}
                />
              );
            })}
          </div>
        </Section>
        {opened && (
          <Section title={t('step_product')}>
            {openOptions.length > 0
              ? <RadioRows buttons label={t(`sectors.${opened}`)} value={picked} options={openOptions} onChange={choose} />
              : loading && <p className="text-ink-muted">{t('loading')}</p>}
          </Section>
        )}
      </div>

      {picked && pickedLabel && (
        <Section title={t('step_time')} aside={<span title={place}>{place}</span>}>
          <div className="space-y-2">
            {!variable && (
              <ChoiceButtons<Metric>
                look="joined"
                label={tp('show')}
                value={pick.qty}
                onChange={(qty) => onChange({ qty })}
                options={QUANTITIES.filter((m) => m !== 'residue' || hasResidue).map((m) => ({ value: m, label: tm(`metrics.${m}`) }))}
              />
            )}
            {time?.info.span && (
              <ChoiceButtons<'value' | 'change'>
                look="joined"
                label={ty('map')}
                value={time.change ? 'change' : 'value'}
                onChange={(mode) => time.onChangeMode(mode === 'change')}
                options={[{ value: 'value', label: ty('value') }, { value: 'change', label: ty('change') }]}
              />
            )}
            {time?.info.total
              ? <MonitorTotal years={time.info} of={{ name: inWords(pickedLabel), residue: !variable && pick.qty === 'residue' }} />
              : variable && <p>{t(`quantity_long.${feedstockUnit(variable)}`)}</p>}
            {time && rangeYears ? (
              <div>
                <p className="mb-1 font-medium tabular-nums">{ty('range', { from: rangeYears[0], to: rangeYears[1] })}</p>
                <BarsPicture bars={time.info.bars} marked={rangeYears} unit={time.info.unit} />
              </div>
            ) : time && time.info.bars.length > 0 ? (
              <YearBars
                bars={time.info.bars}
                year={variable ? feed.pick.year : pick.year}
                unit={time.info.unit}
                playing={time.playing}
                onYear={setYear}
                onPlay={time.onPlay}
              />
            ) : time?.info.loading ? (
              <div>
                <p className="flex min-h-7 items-center gap-1.5 font-medium tabular-nums">
                  <span aria-hidden="true" className="font-normal text-ink-muted">{tm('controls.year')}</span>
                  {(variable ? feed.pick.year : pick.year) ?? ''}
                </p>
                {/* The bars' room, so nothing below them moves when they come. */}
                <div aria-hidden="true" className="h-[62px]" />
              </div>
            ) : (
              <YearRow
                years={variable ? feed.years : years}
                value={variable ? feed.pick.year : pick.year}
                preliminary={variable ? [] : preliminaryYears}
                onChange={setYear}
              />
            )}
            {time?.info.partial && time.info.bars.length > 0 && <p className="text-xs text-ink-muted">{ty('snis_note')}</p>}
            {level && !variable && (
              <div>
                <p aria-hidden="true" className="mb-1 text-ink-muted">{tp('divide_by')}</p>
                <ChoiceButtons<MapLevel>
                  label={tp('divide_by')}
                  columns="grid-cols-[auto_minmax(0,1fr)_auto]"
                  value={level.value}
                  onChange={level.onChange}
                  options={LEVELS.map((l) => ({ value: l, label: tp(`levels.${l}`) }))}
                />
              </div>
            )}
            {hasSatellite && !variable && (
              <div>
                <div className="flex min-h-7 items-center justify-between text-ink-muted">
                  <span aria-hidden="true">{tp('area_from')}</span>
                  <InfoNote title={tp('satellite_title')} label={tp('about', { name: tp('area_from') })}>
                    <p>{tp('satellite_normal')}</p>
                    <p>{tp('satellite_seen')}</p>
                    <p>{tp('satellite_ratio')}</p>
                    <p className="text-ink-muted">{tp('satellite_differ')}</p>
                  </InfoNote>
                </div>
                <ChoiceButtons<MapSource>
                  look="joined"
                  label={tp('area_from')}
                  value={pick.source}
                  onChange={(source) => onChange({ source })}
                  options={AREA_SOURCES.map((s) => ({ value: s, label: tp(`area_sources.${s}`), off: s === 'ratio' && !hasRatio ? tp('ratio_off') : undefined }))}
                />
              </div>
            )}
            {prelim && !variable && preliminaryYears.length > 0 && (
              <SwitchRow label={tm('controls.prelim', { years: preliminaryYears.join(', ') })} on={prelim.on} onToggle={prelim.onToggle} />
            )}
            {empty && !changing && <p role="status" className="text-ink-muted">{tp('empty_view', { place })}</p>}
            {monitorHref && <MonitorLink href={monitorHref} />}
            {onBack && <button type="button" onClick={onBack} className={PANEL_LINK}>{tp('back_to_potential')}</button>}
          </div>
        </Section>
      )}
    </>
  );
}
