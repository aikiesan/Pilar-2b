/** What stays painted between two picks, and what makes it let go. */
import { renderHook } from '@testing-library/react';
import { useHeldPaint } from './useHeldPaint';
import type { YearsOf } from './useMonitorYears';

const crop = (code: string, more: object = {}) => ({ crop: code, metric: 'area', source: 'pam', level: 'municipality', year: 2024, ...more });
const view = (data?: object, release: number | null = 7) => ({ release, data, first: undefined, latest: undefined, years: [], preliminaryYears: [] }) as unknown as YearsOf;
const base = { place: '35', level: 'municipality' as const, shown: true, failed: false, changeLoading: false };
const cane = view(crop('sugarcane'));
const start = () => renderHook((p: { live: YearsOf | null } & Partial<typeof base>) => useHeldPaint(p.live, { ...base, ...p }), { initialProps: { live: cane } as { live: YearsOf | null } & Partial<typeof base> });

it('gives the pick before until the next is in, across releases not known yet', () => {
  const { result, rerender } = start();
  rerender({ live: view(undefined, null) });
  expect(result.current).toEqual({ view: cane, holding: true });
  const soy = view(crop('soybean'));
  rerender({ live: soy });
  expect(result.current).toEqual({ view: soy, holding: false });
});

it.each([
  ['another place', { place: '31' }],
  ['another division', { level: 'uf' as never }],
  ['another release', { live: view(undefined, 8) }],
  ['a failed request', { failed: true }],
  ['a map that shows something else', { shown: false }],
  ['no pick', { live: null }],
])('lets go for %s, and does not take it up again', (_what, change) => {
  const { result, rerender } = start();
  rerender({ live: view(), ...change });
  expect(result.current.holding).toBe(false);
  expect(result.current.view?.data).toBeUndefined();
  rerender({ live: view() });
  expect(result.current.holding).toBe(false);
});

it('waits for both years of the change of another crop, not of the one on the map', () => {
  const { result, rerender } = start();
  rerender({ live: view(crop('soybean')), changeLoading: true });
  expect(result.current.view).toBe(cane);
  rerender({ live: view(crop('soybean')) });
  expect(result.current.view?.data).toMatchObject({ crop: 'soybean' });
  rerender({ live: view(crop('soybean', { year: 2023 })), changeLoading: true });
  expect(result.current).toMatchObject({ holding: false, view: { data: { year: 2023 } } });
});
