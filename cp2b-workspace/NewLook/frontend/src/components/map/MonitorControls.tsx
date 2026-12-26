'use client';

/**
 * The Biomass Monitor's controls: what biomass the map paints (a crop, a herd,
 * aquaculture or urban waste), its quantity and its year, with the source
 * shown as a fixed label. The phones' ribbon opens them in a popover
 * (BiomassMonitorBar); the docked panel has its own (MonitorPanel). No state of its own: the caller binds it to the scope.
 */
import { useId } from 'react';
import { useTranslations } from 'next-intl';
import type { MapSource, Metric } from '@/features/monitor/api/types';
import Segmented from '@/features/monitor/components/Segmented';
import YearStepper from '@/features/monitor/components/YearStepper';
import { cropKey } from '@/features/monitor/lib/keys';
import { MAP_PALETTES } from '@/lib/mapMetrics';
import { useMapPalette } from '@/hooks/useMapPalette';
import { FEEDSTOCK_GROUPS, feedstockSource, feedstockUnit, isFeedstock, type FeedstockGroup, type FeedstockVariable } from '@/lib/feedstock';
import MonitorTotal from './MonitorTotal';
import MonitorLink from './MonitorLink';
import type { CropPick } from './useCropMap';
import type { FeedstockOff, FeedstockPick } from './useFeedstockView';
import type { MonitorYears } from './useMonitorYears';

export interface MonitorBinding {
  crops: Array<{ code: string; has_residue: boolean }>;
  /** Crops without a value in the place, off in the list with this reason. */
  missingCrops?: { codes: ReadonlySet<string>; why: string };
  pick: CropPick;
  years: number[];
  preliminaryYears: number[];
  /** SP and MG: a crop is optional ("nenhuma" goes back to the biogas map). Brasil: always one. */
  allowNone: boolean;
  /** The satellite counts the picked crop's area. */
  hasSatellite?: boolean;
  /** Its two sources share a year. */
  hasRatio?: boolean;
  /** The same view on the Monitor's own page; none for what that page does not have. */
  monitorHref?: string;
  loading?: boolean;
  /** The reader opened the controls: in SP and MG, the Monitor's first request. */
  onOpen: () => void;
  onChange: (patch: Partial<CropPick>) => void;
  onClear: () => void;
  /**
   * Herds, aquaculture and urban waste (PPM and SNIS, every scope). Picking
   * one paints it in place of a crop; the caller keeps the two exclusive.
   */
  feed?: {
    pick: FeedstockPick;
    years: number[];
    /** What cannot be painted now, and why (useFeedstockView). */
    off?: Partial<Record<FeedstockVariable, FeedstockOff>>;
    onChange: (patch: Partial<FeedstockPick>) => void;
  };
  /** The painted view's total, and whether the map shows what changed. */
  time?: { info: MonitorYears; change: boolean; onChangeMode: (change: boolean) => void };
}

const QUANTITIES: readonly Metric[] = ['area', 'production', 'residue'];

/** Where a crop's area can come from, in the order the controls offer them. */
export const AREA_SOURCES: readonly MapSource[] = ['pam', 'mapbiomas', 'ratio'];
/** Each one's name as a source, in Map.monitor_bar. */
export const MONITOR_SOURCE = { pam: 'source', mapbiomas: 'sources.mapbiomas', ratio: 'sources.ratio' } as const satisfies Record<MapSource, string>;

/** The words for each reason, in Map.panel. */
export const WHY_OFF = { sign_in: 'sign_in_to_see', pending: 'access_pending', scope: 'only_sp_mg' } as const satisfies Record<FeedstockOff, string>;

/** Whether the Monitor paints the map now. */
export const isPainted = ({ pick, feed }: Pick<MonitorBinding, 'pick' | 'feed'>) =>
  pick.crop !== null || (feed?.pick.variable ?? null) !== null;

/** On phones: whose area the map paints. */
export function AreaSourceField({ value, hasRatio, onChange }: { value: MapSource; hasRatio: boolean; onChange: (source: MapSource) => void }) {
  const t = useTranslations('Map.panel');
  return (
    <div>
      <span className="mb-1 block text-[0.8125rem] text-ink-muted">{t('area_from')}</span>
      <Segmented<MapSource>
        label={t('area_from')}
        value={value}
        onChange={onChange}
        options={AREA_SOURCES.map((s) => ({ value: s, label: t(`area_sources.${s}`), disabled: s === 'ratio' && !hasRatio, reason: t('ratio_off') }))}
      />
      {!hasRatio && <p className="mt-1 text-[0.8125rem] text-ink-muted">{t('ratio_off')}</p>}
    </div>
  );
}

export function PaletteRadios() {
  const tPalettes = useTranslations('Map.palettes');
  const [palette, setPalette] = useMapPalette();
  const ids = Object.values(MAP_PALETTES).map((p) => p.id);
  return (
    <section aria-label={tPalettes('heading')}>
      <p className="pb-1.5 text-[0.8125rem] text-ink-muted">{tPalettes('heading')}</p>
      <div
        className="grid grid-cols-3 gap-1"
        role="radiogroup"
        aria-label={tPalettes('group_aria')}
        onKeyDown={(e) => {
          // Radio-group keys: arrows move the choice, focus follows it.
          const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
          if (step === 0) return;
          e.preventDefault();
          const next = ids[(ids.indexOf(palette) + step + ids.length) % ids.length];
          setPalette(next);
          e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[ids.indexOf(next)]?.focus();
        }}
      >
        {Object.values(MAP_PALETTES).map((p) => {
          const checked = palette === p.id;
          const name = tPalettes(`${p.id}.label`);
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => setPalette(p.id)}
              title={`${name} — ${tPalettes(`${p.id}.note`)}`}
              className={`flex min-h-11 flex-col justify-center rounded-md border p-1 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-600 ${
                checked ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-line-strong'
              }`}
            >
              <span aria-hidden="true" className="block h-2.5 w-full" style={{ background: `linear-gradient(to right, ${p.ramp.join(',')})` }} />
              <span className="mt-0.5 block truncate text-xs text-ink-muted">{name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function MonitorControls({
  crops, missingCrops, pick, years, preliminaryYears, allowNone, hasSatellite = false, hasRatio = true, monitorHref, loading = false, onChange, onClear, feed, time,
}: Omit<MonitorBinding, 'onOpen'>) {
  const t = useTranslations('Map.monitor_bar');
  const tm = useTranslations('monitor');
  const tPanel = useTranslations('Map.panel');
  const ty = useTranslations('Map.years');
  const cropId = useId();
  const cropLabel = (code: string) => (tm.has(`crops.${cropKey(code)}`) ? tm(`crops.${cropKey(code)}`) : code);
  const current = crops.find((c) => c.code === pick.crop);
  const feedVar = feed?.pick.variable ?? null;
  const painted = isPainted({ pick, feed });
  const pickBiomass = (value: string) => {
    if (isFeedstock(value)) feed?.onChange({ variable: value, year: null });
    else if (value) onChange({ crop: value });
    else onClear();
  };
  const cropOptions = crops.map((c) => (
    <option key={c.code} value={c.code} disabled={missingCrops?.codes.has(c.code)}>
      {missingCrops?.codes.has(c.code) ? `${cropLabel(c.code)} (${missingCrops.why})` : cropLabel(c.code)}
    </option>
  ));

  const span = time?.info.span;

  return (
    <div className="space-y-3">
      {time && painted && <MonitorTotal years={time.info} />}
      <div>
        <label htmlFor={cropId} className="mb-1 block text-[0.8125rem] text-ink-muted">
          {feed ? t('biomass') : t('crop')}
        </label>
        <select
          id={cropId}
          value={feedVar ?? pick.crop ?? ''}
          disabled={loading && crops.length === 0 && !feed}
          onChange={(e) => pickBiomass(e.target.value)}
          className="min-h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-[0.9375rem] text-ink focus-ring"
        >
          {allowNone && <option value="">{t('none')}</option>}
          {loading && crops.length === 0 && <option value="" disabled>{t('loading')}</option>}
          {feed ? (
            <>
              <optgroup label={t('groups.crops')}>{cropOptions}</optgroup>
              {(Object.keys(FEEDSTOCK_GROUPS) as FeedstockGroup[]).map((group) => (
                <optgroup key={group} label={t(`groups.${group}`)}>
                  {FEEDSTOCK_GROUPS[group].map((v) => (
                    <option key={v} value={v} disabled={feed.off?.[v] !== undefined}>
                      {feed.off?.[v] ? `${t(`feedstock.${v}`)} (${tPanel(WHY_OFF[feed.off[v]])})` : t(`feedstock.${v}`)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </>
          ) : (
            cropOptions
          )}
        </select>
      </div>
      {feedVar ? (
        <p className="text-[0.8125rem] text-ink-muted">
          {t('quantity')}: <span className="font-semibold text-ink">{t(`quantity_long.${feedstockUnit(feedVar)}`)}</span>
        </p>
      ) : (
        <div>
          <span className="mb-1 block text-[0.8125rem] text-ink-muted">{t('quantity')}</span>
          <Segmented<Metric>
            label={t('quantity')}
            value={pick.qty}
            onChange={(qty) => onChange({ qty })}
            options={QUANTITIES.map((m) => ({
              value: m,
              label: tm(`metrics.${m}`),
              disabled: !painted || (m === 'residue' && !current?.has_residue),
              reason: painted ? t('residue_off') : t('none'),
            }))}
          />
        </div>
      )}
      {time && painted && span && (
        <div>
          <span className="mb-1 block text-[0.8125rem] text-ink-muted">{ty('map')}</span>
          <Segmented<'value' | 'change'>
            label={ty('map')}
            value={time.change ? 'change' : 'value'}
            onChange={(mode) => time.onChangeMode(mode === 'change')}
            options={[{ value: 'value', label: ty('value') }, { value: 'change', label: ty('change') }]}
          />
        </div>
      )}
      {time?.change && painted && span ? (
        <p className="text-[0.8125rem] text-ink-muted">
          {tm('controls.year')}: <span className="font-semibold tabular-nums text-ink">{ty('range', { from: span[0], to: span[1] })}</span>
        </p>
      ) : feedVar && feed ? (
        <YearStepper years={feed.years} value={feed.pick.year} preliminary={[]} onChange={(year) => feed.onChange({ year })} />
      ) : painted && (
        <YearStepper years={years} value={pick.year} preliminary={preliminaryYears} onChange={(year) => onChange({ year })} />
      )}
      {time?.info.partial && painted && <p className="text-[0.8125rem] text-ink-muted">{ty('snis_note')}</p>}
      {hasSatellite && !feedVar && (
        <AreaSourceField value={pick.source} hasRatio={hasRatio} onChange={(source) => onChange({ source })} />
      )}
      <p className="text-[0.8125rem] text-ink-muted">
        {t('source_label')}:{' '}
        <span className="font-semibold text-ink">{feedVar ? t(`sources.${feedstockSource(feedVar)}`) : t(MONITOR_SOURCE[pick.source])}</span>
      </p>
      {monitorHref && <MonitorLink href={monitorHref} />}
    </div>
  );
}
