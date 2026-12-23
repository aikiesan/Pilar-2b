'use client'

/**
 * The municipality search, always visible at the top of the control card (the
 * Finnish Biomass Atlas found region selection was its users' critical
 * problem). It searches the names already in the release's geometry, so it
 * needs no request of its own: accent- and case-insensitive, prefix matches
 * first, at most 8.
 *
 * `variant="row"` is the same search in /map's control row (Brazil scope):
 * the label is for screen readers only and the box takes the row's ink frame
 * and 44 px height, like the map's own municipality search beside it.
 * `variant="bar"` is that one inside the site header's bar, whose frame it shares.
 */
import { useId, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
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
  variant = 'card',
}: {
  areas: AreaProps[]
  onPick: (code: string) => void
  variant?: 'card' | 'row' | 'bar'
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

  const bar = variant === 'bar'
  const row = variant === 'row' || bar
  const input = (
    <input
      id={`${id}-q`}
      type='search'
      role='combobox'
      autoComplete='off'
      aria-expanded={showList}
      aria-controls={listId}
      aria-autocomplete='list'
      aria-activedescendant={showList && active >= 0 ? `${id}-opt-${active}` : undefined}
      placeholder={row ? t('find_row_placeholder') : t('find_placeholder')}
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
          // Closes the list only: on /map the same key would also close the picked place.
          e.preventDefault()
          setOpen(false)
        }
      }}
      className={
        bar
          ? 'h-full w-full min-w-0 border-0 bg-transparent px-2.5 py-0 text-[0.8125rem] text-ink placeholder:text-ink-muted focus:outline-none focus:ring-0'
          : row
          ? 'min-h-11 w-full border-0 bg-transparent px-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-0'
          : 'min-h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-[0.9375rem] text-ink placeholder:text-ink-muted focus-ring'
      }
    />
  )

  return (
    <div className={bar ? 'relative min-w-0 flex-1' : row ? 'relative w-full sm:w-64 md:w-auto md:min-w-40 md:max-w-80 md:flex-1' : 'relative'} data-tour={row ? 'map-search' : undefined}>
      <label htmlFor={`${id}-q`} className={row ? 'sr-only' : 'mb-1 block text-[0.8125rem] text-ink-muted'}>
        {t('find')}
      </label>
      {row ? (
        <div className={`flex items-center focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-terra-600 ${bar ? 'h-full rounded-r-md' : 'surface-light map-btn border border-line bg-paper'}`}>
          <Search className='ml-3 h-4 w-4 shrink-0 text-ink-muted' aria-hidden='true' />
          {input}
        </div>
      ) : (
        input
      )}
      {showList && (
        <ul
          id={listId}
          role='listbox'
          aria-label={t('find')}
          className={`absolute inset-x-0 top-full mt-1 max-h-72 overflow-auto border border-line bg-paper p-1 ${row ? 'surface-light z-30' : 'z-10'}`}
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
