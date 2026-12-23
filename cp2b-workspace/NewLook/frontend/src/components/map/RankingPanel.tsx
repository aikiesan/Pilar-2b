'use client';

/**
 * The Municípios tab: one state's municipalities by biomethane, in the map's
 * scenario, whole or from one origin. Fifteen a page; a row opens the place, as
 * a click on the map does, and a place picked on the map brings its page.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { RANKING_MEASURES, RANKING_PAGE_SIZE, type RankedMunicipality, type RankingMeasure } from '@/lib/ranking';
import { PANEL_BUTTON } from './PotentialPanel';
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
  /** To São Paulo, from a scope without a ranking. */
  onJump: () => void;
}

export default function RankingPanel({ rows, measure, onMeasure, picked, onPick, loading = false, place, national = false, onJump }: RankingPanelProps) {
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
  const turn = 'grid h-6 w-6 place-items-center rounded text-ink-muted enabled:hover:bg-paper-sunken enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';
  return (
    <div>
      <div role="group" aria-label={t('measures_aria')} className="flex gap-x-3">
        {RANKING_MEASURES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={m === measure}
            onClick={() => onMeasure(m)}
            className={`h-6 ${TOUCH} ${FOCUS} ${m === measure ? 'font-semibold text-terra-800 shadow-[0_2px_0_rgb(var(--terra))]' : 'text-ink-muted hover:text-ink'}`}
          >
            {m === 'total' ? t('measures.total') : tm(`categories.${m}`)}
          </button>
        ))}
      </div>
      <p className="mt-2 flex justify-between text-ink-muted">
        <span>{t('count', { count: rows.length })}</span>
        <abbr title={t('unit_aria')} className="no-underline">{t('unit')}</abbr>
      </p>
      <ol start={from + 1}>
        {shown.map((row) => {
          const on = row.code === picked;
          return (
            <li key={row.code}>
              <button
                type="button"
                aria-current={on || undefined}
                onClick={() => onPick(row.code)}
                className={`flex min-h-[27px] w-full items-center gap-2 rounded-sm text-left hover:text-terra-800 ${TOUCH} ${FOCUS} ${on ? 'bg-[rgb(var(--terra)/0.11)] font-semibold text-terra-800' : 'text-ink'}`}
              >
                <span className="w-6 shrink-0 text-right tabular-nums text-ink-muted">{row.position}</span>
                <span className="min-w-0 flex-1 truncate" title={row.name}>{row.name}</span>
                <span aria-hidden="true" className="h-[5px] w-11 shrink-0 bg-paper-sunken">
                  <span className="block h-full bg-terra-800" style={{ width: `${top > 0 ? (row.value / top) * 100 : 0}%` }} />
                </span>
                <span className="w-9 shrink-0 text-right tabular-nums">{millions(row.value)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-1 flex items-center">
        <p aria-live="polite" className="flex-1 tabular-nums text-ink-muted">{t('range', { from: from + 1, to: from + shown.length })}</p>
        <button type="button" aria-label={t('prev')} disabled={page === 0} onClick={() => setPage(page - 1)} className={`${turn} ${FOCUS}`}>
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button type="button" aria-label={t('next')} disabled={from + RANKING_PAGE_SIZE >= rows.length} onClick={() => setPage(page + 1)} className={`${turn} ${FOCUS}`}>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
