/**
 * SNIS totals are the sum of whoever answered that year, and more cities answer
 * every year: the change and the share of Brazil would compare different cities.
 */
import { render, renderHook, screen } from '@testing-library/react';
import { PLANTED_FOREST } from '@/lib/feedstock';
import MonitorTotal from './MonitorTotal';
import { useMonitorYears, type YearsOf } from './useMonitorYears';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
let mockSource = 'snis';
let mockCrop: unknown;
jest.mock('@/features/monitor/api/queries', () => ({
  useTimeseries: (_: number, request: unknown) => ({ data: request ? mockCrop : undefined, isLoading: false }),
  useFeedstockSeries: (request: { level: string } | null) => ({
    isLoading: false,
    data: request
      ? {
          source: mockSource,
          points: [
            { year: 2014, value: 100, reported: 573, with_value: 230, preliminary: false },
            { year: 2022, value: request.level === 'uf' ? 139 : 400, reported: 716, with_value: 344, preliminary: false },
          ],
        }
      : undefined,
  }),
}));

const viewOf = (variable: string) =>
  ({ release: null, data: { variable, year: 2022, unit: 'mil_m3', values: {} }, years: [2014, 2022], preliminaryYears: [] }) as unknown as YearsOf;
const yearsOf = (variable: string) => renderHook(() => useMonitorYears(viewOf(variable), 'MG', false)).result.current;

it.each(['rdo_rpu_coletado', 'esgoto_coletado', 'esgoto_tratado'])('counts who answered instead of comparing years or places: %s', (variable) => {
  mockSource = 'snis';
  const years = yearsOf(variable);
  render(<MonitorTotal years={years} />);
  // 716 answered; 344 of them treat any sewage.
  expect(screen.getByTestId('monitor-total')).toHaveTextContent('716 municípios informaram em 2022');
  expect(screen.getByTestId('monitor-total')).not.toHaveTextContent(/desde|do Brasil/);
  expect(years.partial).toBe(true);
});

it('keeps both for a herd, which every city has', () => {
  mockSource = 'ibge_ppm';
  const years = yearsOf('bovino');
  render(<MonitorTotal years={years} />);
  expect(screen.getByTestId('monitor-total')).toHaveTextContent(/\+39% desde 2014, 34,8% do Brasil$/);
  expect(years.partial).toBe(false);
});

const satellite = (points: { year: number; value: number }[], year: number) => {
  mockCrop = { series: [{ source: 'mapbiomas', points }] };
  const view = { release: 7, data: { crop: 'cotton', metric: 'area', source: 'mapbiomas', year, unit: 'ha', values: {} }, years: [2014, 2022, 2023, 2024], preliminaryYears: [] } as unknown as YearsOf;
  return renderHook(() => useMonitorYears(view, 'SP', true)).result.current;
};

it('changes between the first and the last year the state has values in', () => {
  const years = satellite([{ year: 2022, value: 200 }, { year: 2023, value: 210 }], 2024);
  expect(years.span).toEqual([2022, 2023]);
  expect(years.total).toMatchObject({ value: 210, sinceYear: 2022 });
  expect(years.total?.since).toBeCloseTo(0.05);
});

it.each([[{ '3106200': null }, null], [{}, null], [{ '3106200': null, '3170206': 0 }, 0], [{ '3106200': 2, '3170206': 3 }, 5]])('sums the planted forest of %j as %s: no data is not zero', (values, sum) => {
  const view = { release: null, data: { variable: PLANTED_FOREST, year: 2022, unit: 'ha', values }, years: [2022], preliminaryYears: [] } as unknown as YearsOf;
  const { total } = renderHook(() => useMonitorYears(view, 'MG', false)).result.current;
  expect(total?.value ?? null).toBe(sum);
});

it('offers no change where the state has no value: the year on screen is the one said', () => {
  const years = satellite([], 2022);
  expect(years).toMatchObject({ span: null, year: 2022, total: null, changed: undefined });
});
