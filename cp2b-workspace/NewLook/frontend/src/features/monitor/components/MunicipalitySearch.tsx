'use client'

/**
 * The municipality search, always visible at the top of the control card (the
 * Finnish Biomass Atlas found region selection was its users' critical
 * problem). It searches the names already in the release's geometry, so it
 * needs no request of its own: accent- and case-insensitive, prefix matches
 * first, at most 8.
 */
import { useId, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { AreaProps } from '../api/types'

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function searchAreas(areas: AreaProps[], query: string, limit = 8): AreaProps[] {
  const q = fold(query.trim())
  if (q.length < 2) return []
  const named = areas.filter(a => a.name)
  const starts = named.filter(a => fold(a.name as string).startsWith(q))
  const contains = named.filter(a => !fold(a.name as string).startsWith(q) && fold(a.name as string).includes(q))
  return [...starts, ...contains].slice(0, limit)
}

export default function MunicipalitySearch({
  areas,
  onPick,
}: {
  areas: AreaProps[]
  onPick: (code: string) => void
}) {
  const t = useTranslations('monitor.controls')
  const id = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const hits = useMemo(() => searchAreas(areas, query), [areas, query])
  const listId = `${id}-list`
  const showList = open && query.trim().length >= 2

  const pick = (code: string) => {
    setQuery('')
    setOpen(false)
    setActive(-1)
    onPick(code)
  }

  return (
    <div className='relative'>
      <label htmlFor={`${id}-q`} className='mb-1 block text-[0.8125rem] text-ink-muted'>
        {t('find')}
      </label>
      <input
        id={`${id}-q`}
        type='search'
        role='combobox'
        autoComplete='off'
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete='list'
        aria-activedescendant={showList && active >= 0 ? `${id}-opt-${active}` : undefined}
        placeholder={t('find_placeholder')}
        value={query}
        onChange={e => {
          setQuery(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={e => {
          if (!showList || hits.length === 0) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const step = e.key === 'ArrowDown' ? 1 : -1
            setActive(a => (a + step + hits.length) % hits.length)
          } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault()
            pick(hits[active].code)
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
        className='min-h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-[0.9375rem] text-ink placeholder:text-ink-muted focus-ring'
      />
      {showList && (
        <ul
          id={listId}
          role='listbox'
          aria-label={t('find')}
          className='absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-auto rounded-lg border border-line-strong bg-paper p-1 shadow-md'
        >
          {hits.length === 0 ? (
            <li role='option' aria-selected={false} aria-disabled='true' className='p-2 text-sm text-ink-muted'>
              {t('no_match')}
            </li>
          ) : (
            hits.map((hit, i) => (
              <li
                key={hit.code}
                id={`${id}-opt-${i}`}
                role='option'
                aria-selected={i === active}
                onMouseDown={e => {
                  e.preventDefault()
                  pick(hit.code)
                }}
                className={`cursor-pointer rounded-md p-2 text-sm ${i === active ? 'bg-paper-sunken' : 'hover:bg-paper-sunken'}`}
              >
                {hit.name} <span className='text-ink-muted'>{hit.uf}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
