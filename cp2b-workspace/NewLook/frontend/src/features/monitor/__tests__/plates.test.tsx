/**
 * The plates below the map, against the captured synthetic samples and the
 * real pt-BR catalog: gaps are named, not left empty; Brazil totals say "not
 * in this release"; the reach plate draws nothing until it has data; the
 * colophon lists the checks. Each passes axe.
 */
import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { axe } from 'jest-axe'
import SourcesPlate from '../components/plates/SourcesPlate'
import ChecksColophon from '../components/plates/ChecksColophon'
import OverTimePlate from '../components/plates/OverTimePlate'
import ReachPlate from '../components/plates/ReachPlate'
import { MonitorApiError } from '../api/client'
import { DEFAULT_STATE } from '../lib/state'
import type { CropsResponse, ReleasesResponse } from '../api/types'
import crops from '../__fixtures__/crops.json'
import releases from '../__fixtures__/releases.json'

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'))
// As built for production, where Apache sends /api elsewhere and /pilar2b/api here.
jest.mock('@/lib/basePath', () => ({ withBasePath: (path: string) => `/pilar2b${path}` }))
jest.mock('../api/queries', () => ({
  useCoverage: () => ({ data: require('../__fixtures__/coverage.json'), isLoading: false, error: null, refetch: jest.fn() }),
  useChecks: () => ({ data: require('../__fixtures__/checks.json'), isLoading: false, error: null, refetch: jest.fn() }),
  useTimeseries: (_release: number, request: { level: string }) =>
    request.level === 'brazil'
      ? { data: undefined, isLoading: false, error: new (jest.requireActual('../api/client').MonitorApiError)(404, { code: 'not_in_release', message: 'Brazil totals is not in this release' }), refetch: jest.fn() }
      : { data: require('../__fixtures__/timeseries_code_5102504_crop_soybean_level_municipality_metric_area.json'), isLoading: false, error: null, refetch: jest.fn() },
}))
jest.mock('../components/useWide', () => ({ useWide: () => true }))

const CROPS = (crops as unknown as CropsResponse).crops
const CURRENT = (releases as unknown as ReleasesResponse).releases.find(r => r.is_current)!
const STATE = { ...DEFAULT_STATE, year: 2024 }

describe('SourcesPlate', () => {
  it('lists every crop and source, names each gap, and says what is not done yet', async () => {
    const { container } = render(<SourcesPlate release={4} crops={CROPS} current={CURRENT} />)
    expect(screen.getAllByRole('row')).toHaveLength(CROPS.length + 1)
    const maize = screen.getByRole('row', { name: /Milho, primeira safra/ })
    expect(within(maize).getByText('sem classe no MapBiomas')).toBeInTheDocument()
    expect(screen.getByText('ainda não executado')).toBeInTheDocument()
    expect(screen.getByText('ainda não publicados')).toBeInTheDocument()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('gives the API addresses under the path the platform is served from', () => {
    render(<SourcesPlate release={4} crops={CROPS} current={CURRENT} />)
    expect(screen.getByText('/pilar2b/api/v1/monitor')).toBeInTheDocument()
    expect(screen.getByText('/pilar2b/api/v1/ogc')).toBeInTheDocument()
  })

  it('keeps the note on a source that is available, beside its years', () => {
    render(<SourcesPlate release={4} crops={CROPS} current={CURRENT} />)
    const second = screen.getByRole('row', { name: /Milho, segunda safra/ })
    const mapbiomas = within(second).getAllByRole('cell')[0]
    expect(mapbiomas).toHaveTextContent('2018–2025')
    expect(mapbiomas).toHaveTextContent('mapas de segunda safra terminam em 2024')
  })
})

describe('OverTimePlate', () => {
  it('asks for Brazil with nothing selected and says it is not in this release', async () => {
    const { container } = render(<OverTimePlate release={4} state={STATE} area={undefined} areaName={undefined} preliminaryYears={[2025]} />)
    expect(screen.getByText('Não está nesta versão')).toBeInTheDocument()
    expect(screen.getByText(/Escolha um município no mapa/)).toBeInTheDocument()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('draws the selected municipality with its provenance', () => {
    render(
      <OverTimePlate
        release={4}
        state={{ ...STATE, area: '5102504' }}
        area={{ level: 'municipality', code: '5102504', name: 'Cáceres', uf: 'MT' }}
        areaName='Cáceres'
        preliminaryYears={[2025]}
      />
    )
    expect(screen.getByRole('img', { name: /Área por ano/ })).toBeInTheDocument()
    expect(screen.getByText(/mapbiomas_zonal_sum/)).toBeInTheDocument()
  })
})

describe('ReachPlate', () => {
  it('draws nothing until the plants are loaded, and keeps the band key', async () => {
    const { container } = render(<ReachPlate />)
    expect(screen.getByText('O alcance chega com o cadastro de usinas')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('ChecksColophon', () => {
  it('lists each stage with its counts and every finding in words', async () => {
    const { container } = render(<ChecksColophon release={4} />)
    expect(screen.getByRole('columnheader', { name: 'Avisos' })).toBeInTheDocument()
    expect(screen.getAllByText(/^Aviso em /).length).toBeGreaterThan(0)
    expect(screen.getByText(/Como citar/)).toBeInTheDocument()
    expect(await axe(container)).toHaveNoViolations()
  })
})

it('keeps the API error type for the plates', () => {
  expect(new MonitorApiError(404, { code: 'not_in_release', message: 'x' }).code).toBe('not_in_release')
})
