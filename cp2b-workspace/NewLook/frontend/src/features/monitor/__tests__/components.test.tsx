/**
 * The Monitor's controls and cards, against the real pt-BR catalog and the
 * captured synthetic samples: what a reader sees for a value, a gap and a
 * missing source, and that each piece passes axe.
 */
import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'jest-axe'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ControlCard from '../components/ControlCard'
import LegendCard from '../components/LegendCard'
import SidePanel from '../components/SidePanel'
import MunicipalitySearch, { searchAreas } from '../components/MunicipalitySearch'
import SyntheticBanner, { isSynthetic } from '../components/SyntheticBanner'
import { DEFAULT_STATE, type MonitorState } from '../lib/state'
import { MonitorApiError } from '../api/client'
import type { AreaProps, CropsResponse, MapResponse, TimeseriesResponse } from '../api/types'
import type { ClassKey } from '../lib/classes'
import crops from '../__fixtures__/crops.json'
import pamMap from '../__fixtures__/map_crop_soybean_level_municipality_metric_area_source_pam_year_2024.json'
import ratioMap from '../__fixtures__/map_crop_soybean_level_municipality_metric_area_source_ratio_year_2024.json'
import maizeMap from '../__fixtures__/map_crop_corn_1st_level_municipality_metric_area_source_mapbiomas_year_2024.json'
import series from '../__fixtures__/timeseries_code_5102504_crop_soybean_level_municipality_metric_area.json'
import rgintAreas from '../__fixtures__/areas_level_municipality_parent_5102.json'

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'))
jest.mock('../api/queries', () => ({
  useTimeseries: jest.fn(() => ({ data: require('../__fixtures__/timeseries_code_5102504_crop_soybean_level_municipality_metric_area.json'), isLoading: false, error: null, refetch: jest.fn() })),
}))

const CROPS = (crops as unknown as CropsResponse).crops
const STATE: MonitorState = { ...DEFAULT_STATE, year: 2024 }
const PAM = pamMap as unknown as MapResponse
const RATIO = ratioMap as unknown as MapResponse

const wrap = (ui: React.ReactElement) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>)

describe('ControlCard', () => {
  const props = {
    state: STATE,
    crops: CROPS,
    years: [2018, 2019, 2020, 2021, 2022, 2023, 2024],
    preliminaryYears: [2025],
    searchAreas: [] as AreaProps[],
    onChange: jest.fn(),
    onPickArea: jest.fn(),
  }

  it('offers every crop of the release and strikes out residue where the release has none', async () => {
    const { container } = render(<ControlCard {...props} />)
    expect(screen.getAllByRole('option')).toHaveLength(CROPS.length)
    const residue = screen.getByRole('button', { name: 'Resíduo' })
    expect(residue).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(residue)
    expect(props.onChange).not.toHaveBeenCalled()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('changes the source and steps the year', () => {
    const onChange = jest.fn()
    render(<ControlCard {...props} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'MapBiomas' }))
    expect(onChange).toHaveBeenCalledWith({ source: 'mapbiomas' })
    fireEvent.click(screen.getByRole('button', { name: 'Ano anterior' }))
    expect(onChange).toHaveBeenCalledWith({ year: 2023 })
    expect(screen.getByRole('button', { name: 'Ano seguinte' })).toBeDisabled()
  })

  it('offers the preliminary year as a toggle', () => {
    const onChange = jest.fn()
    render(<ControlCard {...props} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar 2025 (preliminar)' }))
    expect(onChange).toHaveBeenCalledWith({ prelim: true })
  })
})

describe('MunicipalitySearch', () => {
  const areas = (rgintAreas as { areas: AreaProps[] }).areas

  it('finds names without accents or case, prefix matches first', () => {
    const first = areas[0].name as string
    const hits = searchAreas(areas, first.slice(0, 4).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase())
    expect(hits[0].name?.slice(0, 4)).toBe(first.slice(0, 4))
    expect(searchAreas(areas, 'a')).toEqual([])
  })

  it('picks a municipality from the list with the keyboard', async () => {
    const onPick = jest.fn()
    render(<MunicipalitySearch areas={areas} onPick={onPick} />)
    const box = screen.getByRole('combobox', { name: 'Buscar município' })
    await userEvent.type(box, (areas[0].name as string).slice(0, 4))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(onPick).toHaveBeenCalledWith(searchAreas(areas, (areas[0].name as string).slice(0, 4))[0].code)
  })
})

describe('LegendCard', () => {
  const legendProps = { hidden: new Set<ClassKey>(), onToggleClass: jest.fn(), onShowAll: jest.fn(), collapsed: false, onCollapsedChange: jest.fn() }
  it('prints each class with its range beside the swatch, one swatch for zero or not reported, and the counts', async () => {
    const { container } = render(<LegendCard state={STATE} map={PAM} loading={false} error={null} {...legendProps} />)
    expect(screen.getByRole('heading', { name: 'Soja, área, 2024' })).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')).toHaveLength(5)
    expect(screen.getByRole('checkbox', { name: /abaixo de 107/ })).toBeChecked()
    expect(screen.getByText('zero ou não informado')).toBeInTheDocument()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
    expect(screen.getByText(/1\.676 de 5\.571 municípios com valor/)).toBeInTheDocument()
    expect(screen.getByText(/quantis, provisórios/)).toBeInTheDocument()
    expect(screen.getByText(/pam_declared/)).toBeInTheDocument()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('hides and shows classes from the legend', () => {
    const onToggleClass = jest.fn()
    const onShowAll = jest.fn()
    render(<LegendCard state={STATE} map={PAM} loading={false} error={null} {...legendProps} hidden={new Set<ClassKey>(['q5'])} onToggleClass={onToggleClass} onShowAll={onShowAll} />)
    const top = screen.getByRole('checkbox', { name: /ou mais/ })
    expect(top).not.toBeChecked()
    fireEvent.click(top)
    expect(onToggleClass).toHaveBeenCalledWith('q5')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas as classes' }))
    expect(onShowAll).toHaveBeenCalled()
  })

  it('folds to an edge tab and opens again', () => {
    const onCollapsedChange = jest.fn()
    const { rerender } = render(<LegendCard state={STATE} map={PAM} loading={false} error={null} {...legendProps} onCollapsedChange={onCollapsedChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Recolher a legenda' }))
    expect(onCollapsedChange).toHaveBeenCalledWith(true)
    rerender(<LegendCard state={STATE} map={PAM} loading={false} error={null} {...legendProps} collapsed onCollapsedChange={onCollapsedChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Legenda' }))
    expect(onCollapsedChange).toHaveBeenCalledWith(false)
  })

  it('names a missing ratio for what it is', () => {
    render(<LegendCard state={{ ...STATE, source: 'ratio' }} map={RATIO} loading={false} error={null} {...legendProps} />)
    expect(screen.getByText('sem razão (fonte ausente, zero ou não comparável)')).toBeInTheDocument()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
    expect(screen.getByText(/classes fixas/)).toBeInTheDocument()
  })

  it('says when MapBiomas has no class for the crop, and draws no classes', () => {
    render(<LegendCard state={{ ...STATE, crop: 'corn_1st', source: 'mapbiomas' }} map={maizeMap as unknown as MapResponse} loading={false} error={null} {...legendProps} />)
    expect(screen.getByText('O MapBiomas não tem classe para esta cultura')).toBeInTheDocument()
    expect(screen.queryByText(/abaixo de/)).not.toBeInTheDocument()
  })

  it('shows "not in this release" instead of a number', () => {
    const error = new MonitorApiError(404, { code: 'not_in_release', message: 'residue is not in this release' })
    render(<LegendCard state={{ ...STATE, qty: 'residue' }} map={undefined} loading={false} error={error} {...legendProps} />)
    expect(screen.getByText('Não está nesta versão')).toBeInTheDocument()
  })

  it('titles the classes it shows, not the view still loading', () => {
    // keepPreviousData: while sugarcane production loads, the card still holds soybean area.
    render(<LegendCard state={{ ...STATE, crop: 'sugarcane', qty: 'production', year: 2023 }} map={PAM} loading error={null} {...legendProps} />)
    expect(screen.getByRole('heading', { name: 'Soja, área, 2024' })).toBeInTheDocument()
  })

  it('opens the method in place', () => {
    render(<LegendCard state={STATE} map={PAM} loading={false} error={null} {...legendProps} />)
    fireEvent.click(screen.getByRole('button', { name: 'Sobre este mapa' }))
    expect(screen.getByText(/nunca soma nem tira média/)).toBeInTheDocument()
  })
})

describe('SidePanel', () => {
  const units = new Map<string, AreaProps>(
    Object.keys(PAM.values).map(code => [code, { level: 'municipality', code, name: `M${code}`, uf: code.startsWith('51') ? 'MT' : 'XX' }])
  )
  const base = {
    release: 4,
    state: { ...STATE, area: '5102504' },
    area: units.get('5102504') as AreaProps,
    rgintName: 'Cáceres',
    unitsByCode: units,
    preliminaryYears: [2025],
    hovered: null,
    onHover: jest.fn(),
    onSelect: jest.fn(),
    onClose: jest.fn(),
  }

  it('shows the value as the API sent it, its provenance, the series and the rank in the state', async () => {
    const { container } = wrap(<SidePanel {...base} map={PAM} />)
    expect(screen.getByRole('heading', { name: 'M5102504' })).toBeInTheDocument()
    expect(screen.getByText('MT, região intermediária Cáceres')).toBeInTheDocument()
    expect(screen.getByText(/PAM, declarado, 2024, pam_declared/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Área por ano/ })).toBeInTheDocument()
    expect(screen.getByText(/^Posição 1 de \d+ municípios com valor$/)).toBeInTheDocument()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('names the crop and quantity of the figure it shows', () => {
    // keepPreviousData: the view moved to sugarcane production, the figure is still soybean area.
    wrap(<SidePanel {...base} state={{ ...base.state, crop: 'sugarcane', qty: 'production' }} map={PAM} />)
    expect(screen.getByText('Soja, área, 2024')).toBeInTheDocument()
  })

  it('links the ranked list to the map and selects from it', () => {
    const onHover = jest.fn()
    const onSelect = jest.fn()
    wrap(<SidePanel {...base} map={PAM} onHover={onHover} onSelect={onSelect} />)
    const list = screen.getByRole('list')
    const second = within(list).getAllByRole('button')[1]
    fireEvent.mouseEnter(second)
    expect(onHover).toHaveBeenCalled()
    fireEvent.click(second)
    expect(onSelect).toHaveBeenCalled()
  })

  it.each(['pam', 'mapbiomas'] as const)('reads the same for a 0 and for a missing value of %s, as the map draws them', source => {
    const text = (value: number | null) => {
      const { container, unmount } = wrap(<SidePanel {...base} map={{ ...PAM, source, values: { ...PAM.values, '5102504': value } }} />)
      expect(screen.getByText('Sem valor: zero ou não informado.')).toBeInTheDocument()
      expect(screen.queryByText(/^Posição/)).not.toBeInTheDocument()
      const all = container.textContent
      unmount()
      return all
    }
    expect(text(0)).toBe(text(null))
  })

  it('keeps a ratio of 0 as a figure', () => {
    wrap(<SidePanel {...base} state={{ ...base.state, source: 'ratio' }} map={{ ...RATIO, values: { ...RATIO.values, '5102504': 0 } }} />)
    expect(screen.queryByText(/^Sem razão/)).not.toBeInTheDocument()
  })

  it('says "no ratio" for a blank unit instead of showing a figure', () => {
    const blank = Object.keys(RATIO.values).find(code => RATIO.values[code] === null) as string
    wrap(<SidePanel {...base} state={{ ...STATE, source: 'ratio', area: blank }} area={{ level: 'municipality', code: blank, name: 'Vazio', uf: 'RO' }} map={RATIO} />)
    expect(screen.getByText('Sem razão: uma fonte falta ou é zero, ou as duas áreas não são comparáveis.')).toBeInTheDocument()
  })

  it('uses the captured series unchanged', () => {
    const s = series as unknown as TimeseriesResponse
    expect(s.series.map(x => x.source)).toEqual(['mapbiomas', 'pam'])
  })
})

describe('SyntheticBanner', () => {
  it('appears only while the release label says SYNTHETIC', () => {
    expect(isSynthetic('SYNTHETIC B, Brazil (test data, not real)')).toBe(true)
    expect(isSynthetic('bbp 1.0.0')).toBe(false)
    const { rerender } = render(<SyntheticBanner label='SYNTHETIC B, Brazil (test data, not real)' />)
    expect(screen.getByText('Dados sintéticos de teste.')).toBeInTheDocument()
    rerender(<SyntheticBanner label='bbp 1.0.0' />)
    expect(screen.queryByText('Dados sintéticos de teste.')).not.toBeInTheDocument()
  })
})
