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
let mockError: Error | null = null;
jest.mock('@/features/monitor/api/queries', () => ({
  useTimeseries: (_release: number, request: { metric: string } | null) => ({
    data: request ? mockSeries[request.metric] : undefined,
    isLoading: mockLoading,
    error: mockError,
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
    mockError = null;
    mockSeries = {
      area: pam('ha', [[2022, 100000], [2023, 120000], [2024, 150000], [2025, 1, true]]),
      production: pam('t', [[2023, 400000], [2024, 540000]]),
    };
  });

  it('shows the painted area and its rank in the state, and on the phone sheet the production too', () => {
    const { rerender } = render(crop('5107909'));
    expect(screen.getByRole('heading', { name: 'Sinop, MT' })).toBeInTheDocument();
    expect(screen.getByText('2º de 2 municípios com valor em MT')).toBeInTheDocument();
    expect(screen.getByText('Área pelo IBGE, 2024').nextSibling).toHaveTextContent('150 mil ha');
    expect(screen.queryByText('Produção pelo IBGE, 2024')).not.toBeInTheDocument();
    rerender(crop('5107909', { sheet: true }));
    expect(screen.getByText('Produção pelo IBGE, 2024').nextSibling).toHaveTextContent('540 mil t');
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
    expect(screen.getAllByText('zero ou não informado')).toHaveLength(2); // IBGE's area and production; the satellite has a value
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText(/º de/)).not.toBeInTheDocument();
  });

  it('reads a 0 of either source as zero or not reported, as the crop map draws it', () => {
    mockSeries = { area: { ...pam('ha', [[2024, 0]]), series: [{ source: 'mapbiomas', points: [{ year: 2024, value: 0 }] }, { source: 'pam', points: [{ year: 2024, value: 0 }] }] } as unknown as TimeseriesResponse };
    render(crop('5107909', { map: { ...map, values: { ...map.values, '5107909': 0 } } }));
    expect(screen.getAllByText('zero ou não informado')).toHaveLength(2);
    expect(screen.queryByText(/º de/)).not.toBeInTheDocument();
  });

  describe('the two areas side by side', () => {
    type Points = { year: number; value: number | null }[];
    const both = (obs: Points, dec: Points, ratio: Points, over = {}) =>
      ({ unit: 'ha', series: [{ source: 'mapbiomas', points: obs, ...over }, { source: 'pam', points: dec }], ratio: { unit: '1', rule: 'obs_over_dec', points: ratio } }) as unknown as TimeseriesResponse;
    const y = (value: number | null) => [{ year: 2024, value }];

    it.each([['IBGE', map], ['the satellite', { ...map, source: 'mapbiomas', values: { '5107909': 120000 } }], ['the ratio', { ...map, source: 'ratio', unit: '1', values: { '5107909': 0.79 } }]])(
      'gives both for the year on screen, and the served ratio, while the map paints %s',
      (_what, painted) => {
        // 0.79 is not 120/150: the card shows what is served and divides nothing.
        mockSeries = { area: both(y(120000), y(150000), [{ year: 2023, value: 0.5 }, ...y(0.79)]) };
        render(crop('5107909', { map: painted, state: { ...state, source: (painted as MapResponse).source } }));
        expect(screen.getByText('Área por satélite, 2024').nextSibling).toHaveTextContent('120 mil ha');
        expect(screen.getByText('Área pelo IBGE, 2024').nextSibling).toHaveTextContent('150 mil ha');
        expect(screen.getByText('Satélite ÷ IBGE: 0,79')).toBeInTheDocument();
      },
    );

    it.each([
      ['the satellite does not map the crop', both([], y(150000), [], { unavailable: 'no_class' }), 'Sem razão: o satélite não mapeia esta cultura.'],
      ['IBGE has no area', both(y(5), y(0), []), 'Sem razão: o IBGE não tem área declarada neste ano.'],
      ['the satellite has no value that year', both([], y(150000), []), 'Sem razão: não há valor do satélite neste ano.'],
      ['the source leaves it out', both(y(120000), y(150000), []), 'Sem razão: as duas áreas não são comparáveis aqui.'],
    ])('says why there is no ratio when %s', (_what, series, why) => {
      mockSeries = { area: series };
      render(crop('5107909', { map: { ...map, values: { '5107909': series.series[1].points[0].value } } }));
      expect(screen.getByText(why)).toBeInTheDocument();
      expect(screen.queryByText(/÷ IBGE:/)).not.toBeInTheDocument();
    });

    it('waits for the other source without a reason, and claims nothing when it failed', () => {
      mockSeries = {};
      const { rerender } = render(crop('5107909'));
      expect(screen.getByText('Área por satélite, 2024').nextSibling).toHaveTextContent('carregando');
      expect(screen.queryByText(/Sem razão/)).not.toBeInTheDocument();
      mockError = new Error('down');
      rerender(crop('5107909', { name: 'Sinop ' }));
      expect(screen.queryByText('Área por satélite, 2024')).not.toBeInTheDocument();
      expect(screen.getByText('Área em 2024').nextSibling).toHaveTextContent('150 mil ha');
    });

    it('keeps the ratio the map paints when the two areas did not load', () => {
      mockSeries = {};
      mockError = new Error('down');
      const ratioMap = { ...map, source: 'ratio', unit: '1', values: { '5107909': 0.79 } };
      const { rerender } = render(crop('5107909', { map: ratioMap, state: { ...state, source: 'ratio' } }));
      expect(screen.getByText('Satélite ÷ IBGE em 2024').nextSibling).toHaveTextContent(/^0,79\s*$/);
      rerender(crop('5107925', { map: ratioMap, state: { ...state, source: 'ratio' } }));
      expect(screen.getByText('Satélite ÷ IBGE em 2024').nextSibling).toHaveTextContent(/^sem razão$/);
    });

    it('says the satellite has no map of a year it does not cover, not that it saw none', () => {
      mockSeries = { area: both([{ year: 2024, value: 9 }], [{ year: 2025, value: 450000 }], []) };
      const { rerender } = render(crop('5107909', { map: { ...map, year: 2025 }, satelliteYears: [2008, 2024] }));
      expect(screen.getByText('Área por satélite, 2025').nextSibling).toHaveTextContent('sem mapa neste ano');
      rerender(crop('5107909', { map: { ...map, year: 2025 }, satelliteYears: [2008, 2025] }));
      expect(screen.getByText('Área por satélite, 2025').nextSibling).toHaveTextContent('zero ou não informado');
    });

    it('gives the declared production, and names it, beside the satellite’s area', () => {
      mockSeries = { area: both(y(120000), y(150000), y(0.8)), production: pam('t', [[2024, 540000]]) };
      render(crop('5107909', { sheet: true, map: { ...map, source: 'mapbiomas', values: { '5107909': 120000 } } }));
      // 999 is the production modelled on the satellite's area.
      expect(screen.getByText('Produção pelo IBGE, 2024').nextSibling).toHaveTextContent('540 mil t');
      expect(screen.queryByText(/999/)).not.toBeInTheDocument();
    });

    it('ranks nothing by the ratio, and shows one figure for the production', () => {
      mockSeries = { area: both(y(1), y(2), y(0.5)), production: pam('t', [[2024, 540000]]) };
      const { rerender } = render(crop('5107909', { map: { ...map, source: 'ratio', unit: '1', values: { '5107909': 0.5, '5107925': 1 } } }));
      expect(screen.queryByText(/º de/)).not.toBeInTheDocument();
      rerender(crop('5107909', { state: { ...state, qty: 'production' }, map: { ...map, metric: 'production', unit: 't', values: { '5107909': 540000 } } }));
      expect(screen.getByText('Produção em 2024').nextSibling).toHaveTextContent('540 mil t');
      expect(screen.queryByText(/satélite/i)).not.toBeInTheDocument();
    });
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
