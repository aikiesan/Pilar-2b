'use client';

/**
 * The Municípios tab: one state's municipalities by biomethane, in the map's
 * scenario, whole or from one origin. Ten a page; a row opens the place, as
 * a click on the map does, and a place picked on the map brings its page.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { RANKING_MEASURES, RANKING_PAGE_SIZE, type RankedMunicipality, type RankingMeasure } from '@/lib/ranking';
import { ChoiceButtons, Section } from './panelParts';
import { buttonIcon, ORIGIN_ICONS, PANEL_BUTTON } from './PotentialPanel';
import { useMillions } from './useMillions';

const FOCUS = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600';
const TOUCH = '[@media(pointer:coarse)]:min-h-11';

export interface RankingPanelProps {
  rows: readonly RankedMunicipality[];
  measure: RankingMeasure;
  onMeasure: (measure: RankingMeasure) => void;
  /** The place on the map, by IBGE code. */
  picked: string | null;
  onPick: (code: string) => void;
  loading?: boolean;
  /** The state's name, for the line that says it has none. */
  place: string;
  /** Brasil: the ranking is not here. */
  national?: boolean;
  /** The scenario's name ("Real"). */
  scenarioLabel?: string;
  /** To São Paulo, from a scope without a ranking. */
  onJump: () => void;
}

export default function RankingPanel({ rows, measure, onMeasure, picked, onPick, loading = false, place, national = false, scenarioLabel, onJump }: RankingPanelProps) {
  const t = useTranslations('Map.ranking');
  const tm = useTranslations('Map');
  const millions = useMillions();
  const [page, setPage] = useState(0);
  // The page follows the list and the pick: another origin starts at the top, or where the picked place now is.
  const [seen, setSeen] = useState<{ rows: typeof rows; picked: string | null }>({ rows: [], picked: null });
  if (seen.rows !== rows || seen.picked !== picked) {
    setSeen({ rows, picked });
    const at = picked === null ? -1 : rows.findIndex((r) => r.code === picked);
    if (at >= 0) setPage(Math.floor(at / RANKING_PAGE_SIZE));
    else if (seen.rows !== rows) setPage(0);
  }

  if (national || (rows.length === 0 && !loading)) {
    return (
      <>
        <p>{national ? t('brazil') : t('none', { state: place })}</p>
        <button type="button" onClick={onJump} className={PANEL_BUTTON}>{tm('panel.see_sp')}</button>
      </>
    );
  }
  if (rows.length === 0) return <p role="status" className="text-ink-muted">{t('loading')}</p>;

  const from = page * RANKING_PAGE_SIZE;
  const shown = rows.slice(from, from + RANKING_PAGE_SIZE);
  const top = rows[0].value;
  const left = rows.length - from - shown.length;
  const turn = `min-h-8 flex-1 rounded-[7px] border border-gray-300 px-2 font-semibold text-ink enabled:hover:bg-paper-sunken disabled:cursor-not-allowed disabled:border-line disabled:font-normal disabled:text-ink-muted ${TOUCH} ${FOCUS}`;
  return (
    <>
      <Section title={t('what')}>
        <ChoiceButtons<RankingMeasure>
          look="tall"
          columns="grid-cols-4"
          label={t('measures_aria')}
          value={measure}
          onChange={onMeasure}
          options={RANKING_MEASURES.map((m) => ({
            value: m, label: m === 'total' ? t('measures.total') : tm(`categories.${m}`), icon: buttonIcon(ORIGIN_ICONS[m]),
          }))}
        />
        {scenarioLabel && <p className="mt-1.5 text-xs text-ink-muted">{t('subtitle', { scenario: scenarioLabel })}</p>}
      </Section>
      <Section
        title={page === 0 ? t('top', { count: shown.length }) : t('slice', { from: from + 1, to: from + shown.length })}
        aside={<abbr title={t('unit_aria')} className="no-underline">{t('unit')}</abbr>}
      >
        <ol start={from + 1}>
          {shown.map((row, i) => {
            const on = row.code === picked;
            return (
              <li key={row.code}>
                <button
                  type="button"
                  aria-current={on || undefined}
                  onClick={() => onPick(row.code)}
                  className={`flex min-h-[42px] w-full items-center gap-2.5 rounded-lg text-left hover:bg-paper-sunken ${TOUCH} ${FOCUS} ${on ? 'bg-[#E3F1E9] text-terra-800' : 'text-ink'}`}
                >
                  <span className={`grid h-[26px] min-w-[26px] shrink-0 place-items-center rounded-full px-1 font-semibold tabular-nums ${from + i < 3 ? 'bg-terra-600 text-white' : 'bg-[#EBEFF1] text-ink'}`}>{row.position}</span>
                  <span className="min-w-0 flex-1 pr-1">
                    <span className="flex gap-2">
                      <span className="min-w-0 flex-1 truncate font-semibold" title={row.name}>{row.name}</span>
                      <span className="shrink-0 tabular-nums">{millions(row.value)}</span>
                    </span>
                    <span aria-hidden="true" className="mt-[3px] block h-2 rounded bg-[#EBEFF1]">
                      <span className="block h-full rounded bg-terra-400" style={{ width: `${top > 0 ? (row.value / top) * 100 : 0}%` }} />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p aria-live="polite" className="mb-1.5 mt-2 tabular-nums text-ink-muted">{t('range', { from: from + 1, to: from + shown.length, total: rows.length })}</p>
        <div className="flex gap-2">
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className={turn}>{t('prev')}</button>
          <button type="button" disabled={left <= 0} onClick={() => setPage(page + 1)} className={turn}>
            {t('next', { count: left > 0 ? Math.min(left, RANKING_PAGE_SIZE) : RANKING_PAGE_SIZE })}
          </button>
        </div>
      </Section>
    </>
  );
}
