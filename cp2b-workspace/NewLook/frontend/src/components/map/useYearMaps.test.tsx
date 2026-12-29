/** The years of one crop view: fixed classes, what is asked for and when, and what stays on screen meanwhile. */
import { renderHook } from '@testing-library/react';
import { useYearMaps, STILL } from './useYearMaps';

const mockMap = jest.fn();
const mockSeries = jest.fn();
jest.mock('@/features/monitor/api/queries', () => ({
  useMapValues: (_: number, request: { year: number } | null) => mockMap(request),
  useTimeseries: (_: number, request: unknown) => mockSeries(request),
}));
/** The scope's own totals: SP's cotton by satellite starts in 2015 and ends in 2016 here. */
const seriesOf = (...years: number[]) => ({ isLoading: false, data: { series: [{ source: 'pam', points: years.map((year) => ({ year, value: 1 })) }, { source: 'mapbiomas', points: [] }] } });

const years = [2012, 2013, 2014, 2015, 2016, 2017];
const request = (year: number, crop = 'soybean') => ({ crop, metric: 'area' as const, source: 'pam' as const, year, level: 'municipality' as const, uf: 'SP' });
const served = (r: { year: number; crop: string }) => ({ ...r, release_id: 7, unit: 'ha', values: { a: r.year }, breaks: [r.year, r.year + 1, r.year + 2, r.year + 3] });
const cache = new Map<string, unknown>();
let loading: number[] = [];
const asked = () => [...new Set(mockMap.mock.calls.map(([r]) => r?.year).filter(Boolean))].sort();

beforeEach(() => {
  loading = [];
  cache.clear();
  mockSeries.mockReset().mockReturnValue({ data: undefined, isLoading: false });
  mockMap.mockReset().mockImplementation((r) => {
    if (!r || loading.includes(r.year)) return { data: undefined, error: null, isPlaceholderData: false };
    const key = `${r.crop}${r.year}`;
    if (!cache.has(key)) cache.set(key, served(r));
    return { data: cache.get(key), error: null, isPlaceholderData: false };
  });
});
const hook = (year: number, motion = STILL, preliminary: number[] = []) =>
  renderHook(({ y, crop, m }) => useYearMaps(7, request(y, crop), years, preliminary, m), { initialProps: { y: year, crop: 'soybean', m: motion } });

it('paints a past year with the latest year\'s classes, and asks for those two only', () => {
  const { result } = hook(2015);
  expect(result.current.data).toMatchObject({ year: 2015, values: { a: 2015 }, breaks: [2017, 2018, 2019, 2020] });
  expect(asked()).toEqual([2015, 2017]);
});

it('cuts the classes on the last year that is not preliminary', () => {
  expect(hook(2015, STILL, [2017]).result.current.data?.breaks?.[0]).toBe(2016);
});

it('adds the first bar for the change, and the next year while they play', () => {
  const { result, rerender } = hook(2015, { change: true, playing: false });
  expect(result.current.first).toMatchObject({ year: 2014 });
  expect(result.current.latest).toMatchObject({ year: 2017 });
  expect(asked()).toEqual([2014, 2015, 2017]);
  mockMap.mockClear();
  rerender({ y: 2015, crop: 'soybean', m: { change: false, playing: true } });
  expect(asked()).toEqual([2015, 2016, 2017]);
});

it('keeps the map on screen until the new one and its classes are in', () => {
  const { result, rerender } = hook(2015);
  loading = [2017];
  rerender({ y: 2015, crop: 'coffee', m: STILL });
  expect(result.current.data).toMatchObject({ crop: 'soybean' });
  expect(result.current.settled).toBe(false);
  loading = [];
  rerender({ y: 2015, crop: 'coffee', m: STILL });
  expect(result.current.data).toMatchObject({ crop: 'coffee' });
  expect(result.current.settled).toBe(true);
});

it('takes the change and the classes from the years the scope itself has values in', () => {
  mockSeries.mockReturnValue(seriesOf(2015, 2016));
  const { result } = hook(2017, { change: true, playing: false });
  expect(mockSeries).toHaveBeenCalledWith({ crop: 'soybean', metric: 'area', level: 'uf', code: 'SP' });
  expect(result.current.first).toMatchObject({ year: 2015 });
  expect(result.current.latest).toMatchObject({ year: 2016 });
  expect(asked()).toEqual([2015, 2016, 2017]);
});

it('asks for the scope\'s own last year only, never the country\'s while the totals load', () => {
  mockSeries.mockReturnValue({ data: undefined, isLoading: true });
  const { result, rerender } = hook(2015);
  expect(asked()).toEqual([2015]);
  expect(result.current.data).toBeUndefined();
  mockSeries.mockReturnValue(seriesOf(2015, 2016));
  rerender({ y: 2015, crop: 'soybean', m: STILL });
  expect(asked()).toEqual([2015, 2016]);
  expect(result.current.data).toMatchObject({ year: 2015, breaks: [2016, 2017, 2018, 2019] });
});

it('falls back on the years on offer when the totals fail', () => {
  mockSeries.mockReturnValue({ data: undefined, isLoading: false, error: new Error('down') });
  const { result } = hook(2015);
  expect(asked()).toEqual([2015, 2017]);
  expect(result.current.data).toMatchObject({ breaks: [2017, 2018, 2019, 2020] });
});

it('asks for no first year while the totals load, nor where the scope has no value at all', () => {
  mockSeries.mockReturnValue({ data: undefined, isLoading: true });
  const { result, rerender } = hook(2017, { change: true, playing: false });
  expect(asked()).toEqual([2017]);
  mockSeries.mockReturnValue(seriesOf());
  rerender({ y: 2017, crop: 'soybean', m: { change: true, playing: false } });
  expect(asked()).toEqual([2017]);
  expect(result.current.first).toBeUndefined();
  expect(result.current.data).toMatchObject({ year: 2017 });
});
