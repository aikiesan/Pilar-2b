import type { MapResponse } from '@/features/monitor/api/types';
import { CLASS_COLOR } from '@/features/monitor/lib/classes';
import { CVD_PALETTES, MAP_PALETTES, NO_DATA_FILL, ZERO_FILL } from '@/lib/mapMetrics';
import { cropClassColors, cropFillFor, cropLegendRows, spreadStops } from './cropClasses';

const ramp8 = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7'] as const;
// The served national breaks (bbp map_breaks or the API's quantiles): 5 positive classes.
const map = (values: Record<string, number | null>, extra: Partial<MapResponse> = {}) =>
  ({ unit: 'ha', values, breaks: [10, 20, 30, 40], ...extra }) as unknown as MapResponse;

describe('spreadStops', () => {
  it('takes 5 stops across the whole 8-stop ramp, keeping both ends', () => {
    // Not the first five: that would lose the ramp's dark end (review, 2026-12-10).
    expect(spreadStops(ramp8, 5)).toEqual(['s0', 's2', 's4', 's5', 's7']);
  });

  it('works for any ramp length', () => {
    expect(spreadStops(['a', 'b', 'c', 'd', 'e'], 5)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('cropClassColors', () => {
  it('uses the SP palette, or the CVD palette when daltonic', () => {
    expect(cropClassColors({ daltonic: false, mapPalette: 'greens', cvdPalette: 'viridis' })).toEqual(
      spreadStops(MAP_PALETTES.greens.ramp, 5),
    );
    expect(cropClassColors({ daltonic: true, mapPalette: 'greens', cvdPalette: 'cividis' })).toEqual(
      spreadStops(CVD_PALETTES.cividis.ramp, 5),
    );
  });
});

describe('cropFillFor', () => {
  const colors = ['c1', 'c2', 'c3', 'c4', 'c5'];

  it('paints each positive value with its class on the served breaks', () => {
    const fill = cropFillFor(map({ a: 5, b: 15, c: 25, d: 35, e: 45 }), colors)!;
    expect(['a', 'b', 'c', 'd', 'e'].map(fill)).toEqual(colors);
  });

  it('paints a crop zero as no value: bbp keeps a 0 only where the other source has a figure', () => {
    const fill = cropFillFor(map({ zero: 0, missing: null }), colors)!;
    expect(['zero', 'missing', 'absent'].map(fill)).toEqual([NO_DATA_FILL, NO_DATA_FILL, NO_DATA_FILL]);
  });

  it('keeps the zero of a herd or urban waste apart from no data, both off the ramp', () => {
    const fill = cropFillFor({ ...map({ zero: 0, missing: null }), variable: 'bovino' }, colors)!;
    expect(fill('zero')).toBe(ZERO_FILL);
    expect(fill('missing')).toBe(NO_DATA_FILL);
    expect(fill('absent')).toBe(NO_DATA_FILL);
    expect(ZERO_FILL).not.toBe(NO_DATA_FILL);
  });

  it('paints a ratio with the two-way colours, a 0 as the lowest and a missing one as no data', () => {
    const fill = cropFillFor(map({ zero: 0, near: 1, over: 3, none: null }, { unit: '1', breaks: [0.5, 0.8, 1.25, 2] }), colors)!;
    expect(['zero', 'near', 'over', 'none'].map(fill)).toEqual([CLASS_COLOR.d1, CLASS_COLOR.d3, CLASS_COLOR.d5, NO_DATA_FILL]);
  });

  it('paints nothing until the values are in, or when the API says unavailable', () => {
    expect(cropFillFor(undefined, colors)).toBeNull();
    const unavailable = { unavailable: { code: 'not_in_release' } } as unknown as Partial<MapResponse>;
    expect(cropFillFor(map({}, unavailable), colors)).toBeNull();
  });
});

describe('cropLegendRows', () => {
  it('lists the five classes with the served break limits, highest first, then zero and no data', () => {
    const rows = cropLegendRows({ ...map({ a: 12 }), variable: 'bovino' }, ['c1', 'c2', 'c3', 'c4', 'c5']);
    expect(rows.map((r) => r.color)).toEqual(['c5', 'c4', 'c3', 'c2', 'c1', ZERO_FILL, NO_DATA_FILL]);
    expect(rows.slice(0, 5).map((r) => [r.from, r.to])).toEqual([
      [40, null], [30, 40], [20, 30], [10, 20], [null, 10],
    ]);
    expect(rows.slice(5).map((r) => r.kind)).toEqual(['zero', 'novalue']);
  });

  it('has one row for zero and no value in a crop, and no class rows without breaks', () => {
    expect(cropLegendRows(map({}, { breaks: null }), ['c1', 'c2', 'c3', 'c4', 'c5']).map((r) => r.kind)).toEqual(['novalue']);
  });

  it('names no class over a map without any value, whatever limits it was given', () => {
    const colors = ['c1', 'c2', 'c3', 'c4', 'c5'];
    expect(cropLegendRows(map({ a: null, b: 0 }), colors).map((r) => r.kind)).toEqual(['novalue']);
    expect(cropLegendRows({ ...map({ a: null }), variable: 'bovino' }, colors).map((r) => r.kind)).toEqual(['novalue']);
    // A herd of 0 is the source's own figure.
    expect(cropLegendRows({ ...map({ a: 0 }), variable: 'bovino' }, colors).map((r) => r.kind)).toContain('zero');
  });

  it('paints the values with one colour where there are too few to class, never as missing', () => {
    const colors = ['c1', 'c2', 'c3', 'c4', 'c5'];
    const few = map({ a: 12, b: 900, zero: 0, missing: null }, { breaks: null });
    const fill = cropFillFor(few, colors)!;
    expect([fill('a'), fill('b')]).toEqual(['c3', 'c3']);
    expect([fill('zero'), fill('missing')]).toEqual([NO_DATA_FILL, NO_DATA_FILL]);
    expect(cropLegendRows(few, colors).map((r) => [r.kind, r.color])).toEqual([['few', 'c3'], ['novalue', NO_DATA_FILL]]);
  });
});
