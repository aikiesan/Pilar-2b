'use client'

/**
 * The Biomass Monitor, map first: the map fills the first screen, with the
 * control card at the top left, the legend (and, after a click, the side
 * panel) at the top right, and the plates below the fold.
 *
 * Order of requests: /releases first, so every other key carries the concrete
 * current release id; then /crops to fit the URL view to what the release
 * offers; then geometry (once per level) and the /map values per view.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { AreaProps } from '../api/types'
import type { ClassKey } from '../lib/classes'
import { useAreas, useCrops, useGeometry, useMapValues, useReleases } from '../api/queries'
import { parseState, resolveState, serializeState, yearsFor, type MonitorState } from '../lib/state'
import ControlCard from './ControlCard'
import LegendCard from './LegendCard'
import SidePanel from './SidePanel'
import StateNote from './StateNote'
import SyntheticBanner from './SyntheticBanner'
import { useMonitorFormat } from './useMonitorFormat'
import { useWide } from './useWide'
import ChecksColophon from './plates/ChecksColophon'
import OverTimePlate from './plates/OverTimePlate'
import ReachPlate from './plates/ReachPlate'
import SourcesPlate from './plates/SourcesPlate'
import { ufKey } from '../lib/keys'

const MonitorMap = dynamic(() => import('./MonitorMap'), {
  ssr: false,
  loading: () => <div className='h-full w-full bg-paper-sunken' />,
})

/** Width the floating cards take on wide screens (control 296 + legend 344, plus margins). */
const WIDE_INSETS = { left: 296 + 16, right: 344 + 16 }

export default function MonitorClient() {
  const t = useTranslations('monitor')
  const f = useMonitorFormat()
  const search = useSearchParams()
  const wide = useWide()
  const [hovered, setHovered] = useState<string | null>(null)
  const [hidden, setHidden] = useState<ReadonlySet<ClassKey>>(new Set())
  const [legendFolded, setLegendFolded] = useState(false)
  const toggleClass = useCallback((key: ClassKey) => {
    setHidden(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const releases = useReleases()
  const current = releases.data?.releases.find(r => r.is_current)
  const release = current?.release_id ?? null
  const preliminaryYears = useMemo(() => current?.preliminary_years ?? [], [current])
  const crops = useCrops(release)

  const fromUrl = useMemo(() => parseState(new URLSearchParams(search?.toString() ?? '')), [search])
  const state: MonitorState = useMemo(
    () => (crops.data ? resolveState(fromUrl, crops.data.crops, preliminaryYears) : fromUrl),
    [fromUrl, crops.data, preliminaryYears]
  )

  // Write the view into the current query, keeping parameters that belong to the page around the Monitor.
  const write = useCallback((next: MonitorState) => {
    const current = window.location.search.replace(/^\?/, '')
    const query = serializeState(next, new URLSearchParams(current))
    if (query !== current) window.history.replaceState(null, '', `?${query}`)
  }, [])
  // Put the resolved view (default year, fitted options) in the URL, so it can be shared as is.
  useEffect(() => {
    if (crops.data) write(state)
  }, [crops.data, state, write])

  const update = useCallback(
    (patch: Partial<MonitorState>) => {
      const next = { ...state, ...patch }
      write(crops.data ? resolveState(next, crops.data.crops, preliminaryYears) : next)
    },
    [state, crops.data, preliminaryYears, write]
  )

  const geometry = useGeometry(release, state.level)
  const municipalities = useGeometry(release, 'municipality')
  const states = useGeometry(release, 'uf')
  const rgints = useAreas(release, 'rgint')
  const values = useMapValues(
    release,
    state.year === null ? null : { crop: state.crop, metric: state.qty, source: state.source, year: state.year, level: state.level }
  )

  const unitsByCode = useMemo(() => {
    const byCode = new Map<string, AreaProps>()
    geometry.data?.features.forEach(feature => byCode.set(feature.properties.code, feature.properties))
    return byCode
  }, [geometry.data])
  const searchAreas = useMemo(() => municipalities.data?.features.map(feature => feature.properties) ?? [], [municipalities.data])
  const rgintName = useMemo(() => {
    const names = new Map<string, string>()
    rgints.data?.areas.forEach(a => a.name && names.set(a.code, a.name))
    return names
  }, [rgints.data])

  const areaName = useCallback(
    (unit: AreaProps | undefined, code: string) => unit?.name ?? (t.has(`uf.${ufKey(code)}`) ? t(`uf.${ufKey(code)}`) : code),
    [t]
  )
  const tooltip = useCallback(
    (code: string) => {
      const unit = unitsByCode.get(code)
      const name = areaName(unit, code) + (unit?.uf && state.level !== 'uf' ? ` (${unit.uf})` : '')
      const map = values.data
      if (!map || map.unavailable) return name
      const v = map.values[code]
      if (v === null || v === undefined) return `${name}: ${map.unit === '1' ? t('legend.blank') : t('legend.novalue')}`
      return `${name}: ${f.value(v, map.unit)}${map.unit === '1' ? '' : ` ${map.unit}`}`
    },
    [unitsByCode, areaName, state.level, values.data, t, f]
  )

  const gridLabel = useCallback(
    (value: number, axis: 'lat' | 'lon') =>
      value === 0 ? '0°' : t(axis === 'lat' ? (value < 0 ? 'map.lat_s' : 'map.lat_n') : 'map.lon_w', { v: Math.abs(value) }),
    [t]
  )

  // On wide screens the legend and the side panel share the right column. When a unit is picked,
  // fold the legend to its edge tab so the panel gets the height; unfold it again on close, unless
  // the reader folded or opened it themselves in between.
  const selectedCode = state.area && unitsByCode.has(state.area) ? state.area : null
  // Adjusted while rendering (not in an effect), as React advises for state that follows a prop.
  const hasSelection = selectedCode !== null
  const [hadSelection, setHadSelection] = useState(false)
  const [autoFolded, setAutoFolded] = useState(false)
  if (hasSelection !== hadSelection) {
    setHadSelection(hasSelection)
    if (wide && hasSelection && !legendFolded) {
      setAutoFolded(true)
      setLegendFolded(true)
    } else if (!hasSelection && autoFolded) {
      setAutoFolded(false)
      setLegendFolded(false)
    }
  }
  const foldLegend = useCallback((folded: boolean) => {
    setAutoFolded(false)
    setLegendFolded(folded)
  }, [])

  if (releases.error) {
    return (
      <div className='mx-auto max-w-xl p-8'>
        <StateNote error={releases.error} onRetry={() => releases.refetch()} />
      </div>
    )
  }

  const crop = crops.data?.crops.find(c => c.code === state.crop)
  const years = yearsFor(crop, state, preliminaryYears)
  const selected = selectedCode
  const label = current?.label

  return (
    <>
      <section
        aria-label={t('stage_label')}
        className='relative h-[calc(100dvh-64px)] min-h-[600px] bg-paper max-lg:flex max-lg:h-auto max-lg:min-h-0 max-lg:flex-col max-lg:bg-paper'
      >
        <div className='absolute inset-0 max-lg:relative max-lg:order-2 max-lg:h-[68svh] max-lg:min-h-[360px]'>
          {geometry.data ? (
            <MonitorMap
              geometry={geometry.data}
              states={states.data}
              values={values.data}
              selected={selected}
              hovered={hovered}
              display={state.display}
              hidden={hidden}
              insets={wide ? WIDE_INSETS : { left: 0, right: 0 }}
              label={t('map_label')}
              oceanLabel={t('map.ocean')}
              gridLabel={gridLabel}
              tooltip={tooltip}
              onSelect={code => update({ area: code })}
              onHover={setHovered}
            />
          ) : (
            <div className='flex h-full items-center justify-center'>
              <StateNote error={geometry.error} loading={geometry.isLoading || release === null} onRetry={() => geometry.refetch()} />
            </div>
          )}
        </div>

        <div className='absolute left-4 top-4 z-[1000] max-h-[calc(100%-2rem)] w-[296px] overflow-auto max-lg:static max-lg:order-1 max-lg:mx-3 max-lg:mt-3 max-lg:max-h-none max-lg:w-auto'>
          {crops.data ? (
            <ControlCard
              state={state}
              crops={crops.data.crops}
              years={years}
              preliminaryYears={preliminaryYears}
              searchAreas={searchAreas}
              onChange={update}
              onPickArea={code => update({ level: 'municipality', area: code })}
            />
          ) : (
            <div className='border border-t-[3px] border-ink bg-paper p-4'>
              <StateNote error={crops.error} loading={!crops.error} onRetry={() => crops.refetch()} />
            </div>
          )}
          <SyntheticBanner label={label} className='mt-3 max-lg:hidden' />
        </div>

        <div className='pointer-events-none absolute bottom-4 right-4 top-4 z-[1000] flex w-[344px] flex-col gap-3 overflow-y-auto overscroll-contain max-lg:pointer-events-auto max-lg:overflow-visible max-lg:static max-lg:order-3 max-lg:m-3 max-lg:w-auto max-lg:[&>aside]:-order-1 [&>*]:pointer-events-auto'>
          <LegendCard
            state={state}
            map={values.data}
            loading={values.isLoading}
            error={values.error}
            hidden={hidden}
            onToggleClass={toggleClass}
            onShowAll={() => setHidden(new Set())}
            collapsed={legendFolded}
            onCollapsedChange={foldLegend}
          />
          {selected && release !== null && (
            <SidePanel
              release={release}
              state={state}
              area={unitsByCode.get(selected) as AreaProps}
              rgintName={rgintName.get(unitsByCode.get(selected)?.rgint ?? '')}
              map={values.data}
              unitsByCode={unitsByCode}
              preliminaryYears={preliminaryYears}
              hovered={hovered}
              onHover={setHovered}
              onSelect={code => update({ area: code })}
              onClose={() => update({ area: null })}
            />
          )}
        </div>

        <SyntheticBanner label={label} className='order-0 mx-3 mt-2 lg:hidden' />
      </section>
      {release !== null && current && (
        <>
          <div id='monitor-plates' className='mx-auto max-w-[1200px] px-4 lg:px-8'>
            <OverTimePlate
              release={release}
              state={state}
              area={selected ? unitsByCode.get(selected) : undefined}
              areaName={selected ? areaName(unitsByCode.get(selected), selected) : undefined}
              preliminaryYears={preliminaryYears}
            />
            {crops.data && <SourcesPlate release={release} crops={crops.data.crops} current={current} />}
            <ReachPlate />
          </div>
          <ChecksColophon release={release} />
        </>
      )}
    </>
  )
}
