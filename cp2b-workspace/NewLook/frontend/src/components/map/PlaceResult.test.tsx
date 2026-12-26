/**
 * What the result card says about a picked place: the painted figure with the
 * other one beside it, the rank in the state, and the served series.
 */
import { render, screen } from '@testing-library/react';
import { CropResult, FeedstockResult, BiogasResult } from './PlaceResult';
import { municipalityProps } from '@/test/fixtures/municipality';
import type { MapResponse, TimeseriesResponse } from '@/features/monitor/api/types';
import { DEFAULT_STATE } from '@/features/monitor/lib/state';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

let mockSeries: Record<string, Partial<TimeseriesResponse> | undefined> = {};
let mockLoading = false;
jest.mock('@/features/monitor/api/queries', () => ({
  useTimeseries: (_release: number, request: { metric: string } | null) => ({
    data: request ? mockSeries[request.metric] : undefined,
    isLoading: mockLoading,
    error: null,
  }),
  useFeedstockSeries: (request: { code: string } | null) => ({
    data: request ? { points: [2014, 2015, 2024].map((year, i) => ({ year, value: 100 * (i + 1), with_value: 1, preliminary: false })) } : undefined,
  }),
}));

const pam = (unit: string, points: [number, number | null, boolean?][]) =>
  ({
    unit,
    series: [
      { source: 'mapbiomas', points: [{ year: 2024, value: 999, preliminary: false }] },
      { source: 'pam', points: points.map(([year, value, preliminary = false]) => ({ year, value, preliminary })) },
    ],
  }) as unknown as TimeseriesResponse;

const units = new Map([
  ['5107909', { level: 'municipality' as const, code: '5107909', name: 'Sinop', uf: 'MT' }],
  ['5107925', { level: 'municipality' as const, code: '5107925', name: 'Sorriso', uf: 'MT' }],
  ['3509502', { level: 'municipality' as const, code: '3509502', name: 'Campinas', uf: 'SP' }],
]);
const map = {
  unit: 'ha', year: 2024, metric: 'area', source: 'pam', level: 'municipality',
  values: { '5107909': 150000, '5107925': 600000, '3509502': null },
} as unknown as MapResponse;
const state = { ...DEFAULT_STATE, crop: 'soybean', qty: 'area' as const, year: 2024, level: 'municipality' as const };
const actions = { onOpenProfile: jest.fn(), onClose: jest.fn() };
const crop = (code: string, over = {}) => (
  <CropResult release={1} state={state} area={units.get(code)!} name={units.get(code)!.name} map={map} unitsByCode={units} preliminaryYears={[2025]} {...actions} {...over} />
);

describe('CropResult', () => {
  beforeEach(() => {
    mockLoading = false;
    mockSeries = {
      area: pam('ha', [[2022, 100000], [2023, 120000], [2024, 150000], [2025, 1, true]]),
      production: pam('t', [[2023, 400000], [2024, 540000]]),
    };
  });

  it('shows the painted area and its rank in the state, and on the phone sheet the production too', () => {
    const { rerender } = render(crop('5107909'));
    expect(screen.getByRole('heading', { name: 'Sinop, MT' })).toBeInTheDocument();
    expect(screen.getByText('2º de 2 municípios com valor em MT')).toBeInTheDocument();
    expect(screen.getByText('Área em 2024').nextSibling).toHaveTextContent('150 mil ha');
    expect(screen.queryByText('Produção em 2024')).not.toBeInTheDocument();
    rerender(crop('5107909', { sheet: true }));
    expect(screen.getByText('Produção em 2024').nextSibling).toHaveTextContent('540 mil t');
  });

  it('draws the PAM series without the preliminary years, unless the view asks for them', () => {
    const { rerender } = render(crop('5107909', { sheet: true }));
    expect(screen.getByRole('img', { name: 'Área, de 2022 a 2024' })).toBeInTheDocument();
    rerender(crop('5107909', { sheet: true, state: { ...state, prelim: true } }));
    expect(screen.getByRole('img', { name: 'Área, de 2022 a 2025' })).toBeInTheDocument();
  });

  it('says so when there is no value, and never fills one in', () => {
    mockSeries = { area: pam('ha', []), production: pam('t', []) };
    render(crop('3509502', { sheet: true }));
    expect(screen.getAllByText('zero ou não informado')).toHaveLength(2);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText(/º de/)).not.toBeInTheDocument();
  });

  it('ranks a state among the states', () => {
    const ufs = new Map([['MT', { level: 'uf' as const, code: 'MT' }], ['SP', { level: 'uf' as const, code: 'SP' }]]);
    render(crop('5107909', {
      state: { ...state, level: 'uf' }, area: ufs.get('MT'), name: 'Mato Grosso',
      map: { ...map, level: 'uf', values: { MT: 9, SP: 3 } }, unitsByCode: ufs,
    }));
    expect(screen.getByRole('heading', { name: 'Mato Grosso' })).toBeInTheDocument();
    expect(screen.getByText('1º de 2 estados com valor')).toBeInTheDocument();
  });
});

describe('FeedstockResult', () => {
  it('shows the herd as served, with a source zero as zero and a missing one as no data', () => {
    const data = { variable: 'bovino', unit: 'head', year: 2024, years: [2013, 2014, 2015, 2024], values: { '5107909': 0, '5107925': 1200, '3509502': null } } as never;
    const { rerender } = render(<FeedstockResult variable="bovino" data={data} area={units.get('5107909')!} unitsByCode={units} {...actions} />);
    expect(screen.getByText('Bovinos em 2024').nextSibling).toHaveTextContent('0 cab.');
    // Its own years, from 2014.
    expect(screen.getByRole('img', { name: '100 cabeças em 2014, 300 cabeças em 2024' })).toBeInTheDocument();
    expect(screen.getByText('Desde 2014').nextSibling).toHaveTextContent('+200 (+200%)');
    rerender(<FeedstockResult variable="bovino" data={data} area={units.get('3509502')!} unitsByCode={units} {...actions} />);
    expect(screen.getByText('sem dado')).toBeInTheDocument();
  });
});

describe('BiogasResult', () => {
  const feature = (code: string, name: string, n4: number | null) =>
    ({ type: 'Feature', geometry: null, properties: municipalityProps({ ibge_code: code, name, ch4_cp2b_n4_m3_year: n4 } as never) }) as never;
  const features = [feature('3509502', 'Campinas', 2_000_000), feature('3550308', 'São Paulo', 5_000_000)];

  it('ranks by methane and pairs the biomass with the methane a year', () => {
    render(<BiogasResult municipality={features[0]} features={features} metric="biomass_tons" scenario="real" biomassType="total" selectedResidues={[]} {...actions} sheet />);
    expect(screen.getByRole('heading', { name: 'Campinas, SP' })).toBeInTheDocument();
    expect(screen.getByText('2º de 2 municípios de SP em metano')).toBeInTheDocument();
    expect(screen.getByText(/Metano acessível/).nextSibling).toHaveTextContent('2 mi Nm³/ano');
  });

  it('has no rank and no methane where none was calculated', () => {
    const none = feature('3100104', 'Abadia dos Dourados', null);
    render(<BiogasResult municipality={none} features={[none]} metric="biomass_tons" scenario="real" biomassType="total" selectedResidues={[]} {...actions} sheet />);
    expect(screen.queryByText(/º de/)).not.toBeInTheDocument();
    expect(screen.getByText(/Metano acessível/).nextSibling).toHaveTextContent('sem dado');
  });
});
