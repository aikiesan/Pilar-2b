'use client';

/**
 * The Monitor tab: what biomass the map paints and how, in every scope. Five
 * sectors, one open at a time, each a list to pick from; then the quantity, the
 * value or its change, the year and, in Brasil, the division. The scope's total
 * is on top. A biomass the scope has no data for stays
 * in its list, off, with the reason.
 *
 * No state of its own but the open sector: the caller binds it to the scope
 * (useCropMap and useFeedstockView in SP and MG, useBrazilView in Brasil).
 */
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Beef, Building2, ChevronLeft, ChevronRight, Fish, Trees, Wheat, type LucideIcon } from 'lucide-react';
import { isRegion } from '@/data/brazilStates';
import { useEmptyFeedstocks } from '@/features/monitor/api/queries';
import type { MapLevel, Metric } from '@/features/monitor/api/types';
import { cropKey } from '@/features/monitor/lib/keys';
import { FEEDSTOCK_GROUPS, feedstockGroup, feedstockUnit, isFeedstock, type FeedstockGroup, type FeedstockVariable } from '@/lib/feedstock';
import { CheckRow, HAIRLINE, InfoNote, PanelRow, RadioRows, TextChoice, ValueSelect, type Choice } from './panelParts';
import MonitorTotal from './MonitorTotal';
import { WHY_OFF } from './MonitorControls';
import { PANEL_LINK } from './PotentialPanel';
import type { CropPick } from './useCropMap';
import type { FeedstockOff, FeedstockPick } from './useFeedstockView';
import type { MonitorYears } from './useMonitorYears';
import YearBars, { BarsPicture } from './YearBars';

type Sector = 'crops' | FeedstockGroup;
const SECTORS: readonly { key: Sector; icon: LucideIcon }[] = [
  { key: 'crops', icon: Wheat },
  { key: 'herds', icon: Beef },
  { key: 'urban', icon: Building2 },
  { key: 'aquaculture', icon: Fish },
  { key: 'forest', icon: Trees },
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
    'grid h-6 w-6 place-items-center rounded text-ink-muted enabled:hover:bg-paper-sunken enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';
  return (
    <PanelRow label={t('year')}>
      <button type="button" className={`-ml-1.5 ${arrow}`} aria-label={t('year_prev')} disabled={at <= 0} onClick={() => onChange(years[at - 1])}>
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <output aria-live="polite" className="min-w-9 px-1 text-center font-medium tabular-nums text-ink">
        {value === null ? '' : preliminary.includes(value) ? t('year_preliminary', { year: value }) : value}
      </output>
      <button type="button" className={arrow} aria-label={t('year_next')} disabled={at < 0 || at >= years.length - 1} onClick={() => onChange(years[at + 1])}>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </PanelRow>
  );
}

export default function MonitorPanel({
  uf, place, crops, missingCrops, pick, years, preliminaryYears, hasSatellite, loading = false, onChange, feed,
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
  const hasResidue = crops.find((c) => c.code === pick.crop)?.has_residue ?? false;

  return (
    <>
      {notice}
      {time && picked && <MonitorTotal years={time.info} />}
      <div data-tour="map-themes">
        {SECTORS.map(({ key, icon: Icon }) => {
          const open = opened === key;
          const options = optionsOf(key);
          return (
            <div key={key}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpened(open ? null : key)}
                className={`flex min-h-[25px] w-full items-center gap-2 text-left text-[0.8125rem] hover:text-terra-800 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600 [@media(pointer:coarse)]:min-h-11 ${
                  key === paintedSector || open ? 'font-semibold text-ink' : 'text-ink'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0 text-terra-800" strokeWidth={1.7} aria-hidden="true" />
                <span className="flex-1">{t(`sectors.${key}`)}</span>
                <span className="max-w-[7rem] truncate text-xs font-normal text-ink-muted">
                  {key === paintedSector ? pickedLabel : options.length > 0 ? options.length : ''}
                </span>
                <ChevronRight className={`h-3 w-3 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
              </button>
              {open && options.length > 0 && <RadioRows label={t(`sectors.${key}`)} value={picked} options={options} onChange={choose} />}
              {open && options.length === 0 && loading && <p className="pb-1 pl-[26px] text-ink-muted">{t('loading')}</p>}
            </div>
          );
        })}
      </div>

      {picked && (
        <>
          <hr className={HAIRLINE} />
          {variable ? (
            <PanelRow label={tp('show')}>
              <span className="font-medium">{t(`quantity_long.${feedstockUnit(variable)}`)}</span>
            </PanelRow>
          ) : (
            <TextChoice<Metric>
              label={tp('show')}
              value={pick.qty}
              onChange={(qty) => onChange({ qty })}
              options={QUANTITIES.filter((m) => m !== 'residue' || hasResidue).map((m) => ({ value: m, label: tm(`metrics.${m}`) }))}
            />
          )}
          {time?.info.span && (
            <TextChoice<'value' | 'change'>
              label={ty('map')}
              value={time.change ? 'change' : 'value'}
              onChange={(mode) => time.onChangeMode(mode === 'change')}
              options={[{ value: 'value', label: ty('value') }, { value: 'change', label: ty('change') }]}
            />
          )}
          {time && changing && time.info.span ? (
            <>
              <PanelRow label={tm('controls.year')}>
                <span className="font-medium tabular-nums">{ty('range', { from: time.info.span[0], to: time.info.span[1] })}</span>
              </PanelRow>
              <BarsPicture bars={time.info.bars} marked={time.info.span} unit={time.info.unit} />
            </>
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
            <>
              <PanelRow label={tm('controls.year')}>
                <span className="font-medium tabular-nums">{(variable ? feed.pick.year : pick.year) ?? ''}</span>
              </PanelRow>
              {/* The bars' room, so nothing below them moves when they come. */}
              <div aria-hidden="true" className="h-[46px]" />
            </>
          ) : (
            <YearRow
              years={variable ? feed.years : years}
              value={variable ? feed.pick.year : pick.year}
              preliminary={variable ? [] : preliminaryYears}
              onChange={setYear}
            />
          )}
          {time?.info.partial && time.info.bars.length > 0 && <p className="leading-tight text-ink-muted">{ty('snis_note')}</p>}
          {level && !variable && (
            <ValueSelect<MapLevel>
              label={tp('divide_by')}
              value={level.value}
              onChange={level.onChange}
              options={LEVELS.map((l) => ({ value: l, label: tp(`levels.${l}`) }))}
            />
          )}
          {hasSatellite && !variable && (
            <CheckRow label={tp('satellite')} on={pick.satellite} onToggle={() => onChange({ satellite: !pick.satellite })}>
              <InfoNote title={tp('satellite_title')} label={tp('about', { name: tp('satellite') })}>
                <p>{tp('satellite_normal')}</p>
                <p>{tp('satellite_seen')}</p>
                <p className="text-ink-muted">{tp('satellite_differ')}</p>
              </InfoNote>
            </CheckRow>
          )}
          {prelim && !variable && preliminaryYears.length > 0 && (
            <CheckRow label={tm('controls.prelim', { years: preliminaryYears.join(', ') })} on={prelim.on} onToggle={prelim.onToggle} />
          )}
          {empty && !changing && <p role="status" className="mt-1 text-ink-muted">{tp('empty_view', { place })}</p>}
          {onBack && (
            <button type="button" onClick={onBack} className={`mt-1 ${PANEL_LINK}`}>{tp('back_to_potential')}</button>
          )}
        </>
      )}
    </>
  );
}
