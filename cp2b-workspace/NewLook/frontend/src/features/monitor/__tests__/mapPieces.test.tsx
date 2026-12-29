/**
 * The Monitor pieces /map hosts in its Brazil scope (BbpLegend, the row
 * search) and what the API's #72 changes show (the positive-value count, the
 * SIDRA flags), against the real pt-BR catalog and the captured samples.
 */
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'jest-axe'
import BbpLegend from '../components/BbpLegend'
import MunicipalitySearch from '../components/MunicipalitySearch'
import SeriesChart from '../components/SeriesChart'
import { DEFAULT_STATE, type MonitorState } from '../lib/state'
import { MonitorApiError } from '../api/client'
import type { AreaProps, MapResponse, TimeseriesResponse } from '../api/types'
import type { ClassKey } from '../lib/classes'
import pamMap from '../__fixtures__/map_crop_soybean_level_municipality_metric_area_source_pam_year_2024.json'
import ratioMap from '../__fixtures__/map_crop_soybean_level_municipality_metric_area_source_ratio_year_2024.json'
import maizeMap from '../__fixtures__/map_crop_corn_1st_level_municipality_metric_area_source_mapbiomas_year_2024.json'
import series from '../__fixtures__/timeseries_code_5102504_crop_soybean_level_municipality_metric_area.json'
import rgintAreas from '../__fixtures__/areas_level_municipality_parent_5102.json'

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'))

const STATE: MonitorState = { ...DEFAULT_STATE, year: 2024 }
const PAM = pamMap as unknown as MapResponse
const RATIO = ratioMap as unknown as MapResponse
const legend = { error: null, hidden: new Set<ClassKey>(), onToggleClass: jest.fn(), onShowAll: jest.fn() }

describe('BbpLegend', () => {
  it('titles the view and lists the five classes from the API breaks, highest first, one row for zero or no value, and the count', async () => {
    const { container } = render(<BbpLegend state={STATE} map={PAM} {...legend} />)
    expect(screen.getByRole('heading', { name: 'Soja, área, 2024' })).toBeInTheDocument()
    const classes = screen.getAllByRole('checkbox')
    expect(classes).toHaveLength(5)
    expect(classes[0]).toHaveAccessibleName(/ou mais/)
    expect(classes[4]).toHaveAccessibleName(/abaixo de 107/)
    expect(screen.getByRole('checkbox', { name: /abaixo de 107/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /ou mais/ })).toBeChecked()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
    expect(screen.getByText('zero ou não informado')).toBeInTheDocument()
    // counts.with_value counts the positive values (PR #72), and the line says so.
    expect(screen.getByText('1.676 de 5.571 municípios com valor acima de zero')).toBeInTheDocument()
    expect(screen.getByText(/quantis, provisórios/)).toBeInTheDocument()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('hides a class from its check and shows them all again', () => {
    const onToggleClass = jest.fn()
    const onShowAll = jest.fn()
    render(<BbpLegend state={STATE} map={PAM} {...legend} hidden={new Set<ClassKey>(['q1'])} onToggleClass={onToggleClass} onShowAll={onShowAll} />)
    const lowest = screen.getByRole('checkbox', { name: /abaixo de 107/ })
    expect(lowest).not.toBeChecked()
    fireEvent.click(lowest)
    expect(onToggleClass).toHaveBeenCalledWith('q1')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas as classes' }))
    expect(onShowAll).toHaveBeenCalled()
  })

  it('reads a ratio map as a ratio: no zero swatch, and the count is of units with a ratio', () => {
    render(<BbpLegend state={{ ...STATE, source: 'ratio' }} map={RATIO} {...legend} />)
    expect(screen.getByRole('heading', { name: /área observada ÷ declarada, 2024/ })).toBeInTheDocument()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')[0]).toHaveAccessibleName(/abaixo de/)
    expect(screen.getByText('sem razão (fonte ausente, zero ou não comparável)')).toBeInTheDocument()
    expect(screen.getByText(/municípios com razão$/)).toBeInTheDocument()
  })

  it('says why a view has no classes instead of drawing any', () => {
    render(<BbpLegend state={{ ...STATE, crop: 'corn_1st', source: 'mapbiomas' }} map={maizeMap as unknown as MapResponse} {...legend} />)
    expect(screen.getByText('O MapBiomas não tem classe para esta cultura')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('shows the loading and "not in this release" notes, never a number', () => {
    const { rerender } = render(<BbpLegend state={STATE} map={undefined} {...legend} />)
    expect(screen.getByRole('status')).toHaveTextContent('Carregando')
    const error = new MonitorApiError(404, { code: 'not_in_release', message: 'residue is not in this release' })
    rerender(<BbpLegend state={{ ...STATE, qty: 'residue' }} map={undefined} {...legend} error={error} />)
    expect(screen.getByText('Não está nesta versão')).toBeInTheDocument()
  })
})

describe('SeriesChart SIDRA flags', () => {
  const base = series as unknown as TimeseriesResponse
  const flagged: TimeseriesResponse = {
    ...base,
    series: base.series.map(s =>
      s.source !== 'pam'
        ? s
        : {
            ...s,
            points: s.points.map(p =>
              p.year === 2019 ? { ...p, value: null, flag: 'suppressed' as const }
                : p.year === 2020 ? { ...p, value: null, flag: 'not_available' as const }
                  : p.year === 2021 ? { ...p, flag: 'ok' as const }
                    : p
            ),
          }
    ),
  }

  it('names the years bbp flags, and says nothing for ok or no flag', () => {
    render(<SeriesChart data={flagged} preliminaryYears={[2025]} showPreliminary={false} compact />)
    expect(screen.getByText('SIDRA: não disponível em 2020; sigilo em 2019')).toBeInTheDocument()
  })

  it('names the years IBGE has no record of in their own note, apart from the SIDRA symbols', () => {
    const noRecord: TimeseriesResponse = {
      ...flagged,
      series: flagged.series.map(s =>
        s.source !== 'pam'
          ? s
          : {
              ...s,
              points: s.points.map(p =>
                p.year === 2019 || p.year === 2020 ? { ...p, value: null, flag: 'no_record' as const }
                  : p.year === 2021 ? { ...p, value: null, flag: 'suppressed' as const }
                    : p
              ),
            }
      ),
    }
    render(<SeriesChart data={noRecord} preliminaryYears={[2025]} showPreliminary={false} compact />)
    expect(screen.getByText('O IBGE não tem registro para 2019, 2020')).toBeInTheDocument()
    expect(screen.getByText('SIDRA: sigilo em 2021')).toBeInTheDocument()
  })

  it('gives the reason even when there is no line to draw', () => {
    const point = (year: number) => ({ year, value: null, min: null, max: null, preliminary: false, flag: 'no_record' as const })
    const empty: TimeseriesResponse = { ...base, ratio: undefined, series: base.series.map(s => ({ ...s, points: s.source === 'pam' ? [2008, 2009].map(point) : [] })) }
    render(<SeriesChart data={empty} preliminaryYears={[]} showPreliminary={false} compact />)
    expect(screen.getByText('O IBGE não tem registro para 2008, 2009')).toBeInTheDocument()
    expect(screen.queryByText(/SIDRA:/)).not.toBeInTheDocument()
  })

  it('has no flag line when no point carries a flag', () => {
    render(<SeriesChart data={base} preliminaryYears={[2025]} showPreliminary={false} compact />)
    expect(screen.queryByText(/SIDRA:/)).not.toBeInTheDocument()
  })
})

describe('MunicipalitySearch in the map row', () => {
  const areas = (rgintAreas as { areas: AreaProps[] }).areas

  it('keeps its name for screen readers and picks with the keyboard', async () => {
    const onPick = jest.fn()
    const { container } = render(<MunicipalitySearch variant='row' areas={areas} onPick={onPick} />)
    const box = screen.getByRole('combobox', { name: 'Buscar município' })
    expect(box).toHaveAttribute('placeholder', 'Buscar município')
    expect(container.querySelector('label')).toHaveClass('sr-only')
    await userEvent.type(box, (areas[0].name as string).slice(0, 4))
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(await axe(container)).toHaveNoViolations()
  })

  it('takes the Escape that closes its list, so /map does not also close the picked place', async () => {
    render(<MunicipalitySearch variant='row' areas={areas} onPick={jest.fn()} />)
    const box = screen.getByRole('combobox', { name: 'Buscar município' })
    await userEvent.type(box, (areas[0].name as string).slice(0, 4))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    let seen: boolean | null = null
    const onKey = (e: KeyboardEvent) => {
      seen = e.defaultPrevented
    }
    window.addEventListener('keydown', onKey)
    fireEvent.keyDown(box, { key: 'Escape' })
    window.removeEventListener('keydown', onKey)
    expect(seen).toBe(true)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
