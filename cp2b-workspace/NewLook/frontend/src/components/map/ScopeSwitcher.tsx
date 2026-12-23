/**
 * Public scope switcher: canonical São Paulo plus the Minas Gerais pilot and,
 * while the Biomass Monitor's switch is on (`brazilEnabled`), Brazil first:
 * the national bbp biomass map.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, ChevronDown, Crosshair } from 'lucide-react';
import { getState, SCOPE_BRAZIL, type MapScope } from '@/data/brazilStates';
import { useFormat } from '@/hooks/useFormat';

interface ScopeSwitcherProps {
  scope: MapScope;
  onScopeChange: (scope: MapScope) => void;
  count?: number;
  className?: string;
  /** Offer Brazil (the bbp layer) first. Off unless NEXT_PUBLIC_MONITOR_ENABLED is on. */
  brazilEnabled?: boolean;
  /** In the header's bar: no frame of its own, the state's name only. */
  bar?: boolean;
}

const PUBLIC_SCOPES = ['35', '31'] as const;
const SCOPES_WITH_BRAZIL = [SCOPE_BRAZIL, '35', '31'] as const;

export default function ScopeSwitcher({ scope, onScopeChange, count, className = '', brazilEnabled = false, bar = false }: ScopeSwitcherProps) {
  const t = useTranslations('Map.scope');
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const brazil = brazilEnabled && scope === SCOPE_BRAZIL;
  const state = brazil ? undefined : getState(scope) ?? getState('35');
  const scopes: readonly MapScope[] = brazilEnabled ? SCOPES_WITH_BRAZIL : PUBLIC_SCOPES;
  const optionLabel = (code: MapScope) =>
    code === SCOPE_BRAZIL ? t('br_option') : t(code === '35' ? 'sp_option' : 'mg_option');

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); // the map's Escape (clear the selection) skips it
      setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (next: MapScope) => {
    onScopeChange(next);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className={`surface-light relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={brazilEnabled ? t('toggle_title_br') : t('toggle_title')}
        className={
          bar
            ? 'flex h-full items-center gap-1.5 whitespace-nowrap rounded-l-md px-3 text-[0.8125rem] font-semibold text-ink transition-colors duration-100 hover:bg-paper-sunken focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-terra-600'
            : 'flex min-h-[44px] items-center gap-1.5 px-3 py-2.5 map-btn border border-line bg-paper text-sm font-semibold text-ink transition-colors duration-100 hover:bg-paper-sunken'
        }
      >
        {!bar && <Crosshair className="h-4 w-4 shrink-0 text-terra-800" aria-hidden="true" />}
        <span className={bar ? 'sr-only' : 'font-normal text-ink-muted'}>{t('label')}</span>
        <span className="max-w-[9rem] truncate">
          {brazil ? t('br_name') : state?.nome ?? 'São Paulo' /* i18n-exempt: proper noun */}
        </span>
        {scope === '31' && <span className="rounded bg-terra-800/10 px-1.5 py-0.5 text-xs text-terra-800">beta</span>}
        <ChevronDown className={`${bar ? 'h-3 w-3' : 'h-4 w-4'} text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div role="listbox" className="map-pop absolute left-0 top-full z-[1200] mt-1 w-64 border border-line bg-paper p-1">
          {scopes.map((code) => {
            const active = scope === code;
            return (
              <button
                key={code}
                role="option"
                aria-selected={active}
                onClick={() => pick(code)}
                className={`flex min-h-11 w-full items-center justify-between rounded-md px-3 py-2 text-sm transition-colors duration-100 ${
                  active
                    ? 'bg-terra-800 text-white'
                    : 'text-ink hover:bg-paper-sunken'
                }`}
              >
                <span>{optionLabel(code)}</span>
                {active && <Check className="h-4 w-4" />}
              </button>
            );
          })}
          {typeof count === 'number' && (
            <p className="mt-1 border-t border-line px-3 py-2 text-xs text-ink-muted">
              {t('shown', { count: format.number(count) })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
