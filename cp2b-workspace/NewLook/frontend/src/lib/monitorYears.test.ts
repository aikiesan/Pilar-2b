import { NO_DATA_FILL } from '@/lib/mapMetrics';
import {
  CHANGE_COLORS, barsOf, change, changeFillFor, changeLegendRows, changeMap, fixedClasses, latestFinal, largest, movers, nextYear,
} from './monitorYears';

const point = (year: number, value: number | null, preliminary = false) => ({ year, value, preliminary });

describe('barsOf', () => {
  it('draws one bar a year from 2014, from zero, and leaves an empty year in its place', () => {
    const bars = barsOf([point(2013, 900), point(2014, 50), point(2016, 100)], [2014, 2015, 2016]);
    expect(bars.map((b) => [b.year, b.share])).toEqual([[2014, 0.5], [2015, null], [2016, 1]]);
  });

  it('shows a year with a total of zero as a year that has data', () => {
    expect(barsOf([point(2014, 10), point(2015, 0)], [2014, 2015])[1]).toMatchObject({ value: 0, share: 0 });
  });

  it('is empty until the totals are in, and with only one year', () => {
    expect(barsOf(undefined, [2014, 2015])).toEqual([]);
    expect(barsOf([point(2014, 10)], [2014, 2015])).toEqual([]);
  });
});

describe('years', () => {
  it('takes the last year that is not preliminary for the classes', () => {
    expect(latestFinal([2023, 2024, 2025], [2025])).toBe(2024);
    expect(latestFinal([2025], [2025])).toBe(2025);
    expect(latestFinal([], [])).toBeNull();
  });

  it('steps over the years without data, and ends after the last', () => {
    const bars = barsOf([point(2014, 1), point(2016, 2)], [2014, 2015, 2016]);
    expect(nextYear(bars, 2014)).toBe(2016);
    expect(nextYear(bars, 2016)).toBeNull();
    expect(nextYear(bars, 2016, -1)).toBe(2014);
    // A link to a year before the bars: the first bar is next.
    expect(nextYear(bars, 2010)).toBe(2014);
  });
});

describe('change', () => {
  it('gives the difference and its percentage, with no percentage from zero', () => {
    expect(change(100, 50)).toEqual({ amount: -50, percent: -0.5 });
    expect(change(0, 90)).toEqual({ amount: 90, percent: null });
    expect(change(null, 90)).toBeNull();
    expect(change(100, undefined)).toBeNull();
  });
});

describe('fixedClasses', () => {
  const at = (year: number, breaks: number[] | null, crop = 'soybean') => ({ crop, metric: 'area', source: 'pam', unit: 'ha', year, values: { a: 1 }, breaks });
  it('paints any year with the classes of the latest', () => {
    expect(fixedClasses(at(2014, [1, 2, 3, 4]), at(2024, [10, 20, 30, 40]))).toMatchObject({ year: 2014, breaks: [10, 20, 30, 40] });
  });
  it('never borrows the classes of another biomass', () => {
    expect(fixedClasses(at(2014, [1, 2, 3, 4]), at(2024, [10, 20, 30, 40], 'coffee'))).toBeUndefined();
  });
  it('waits for the latest year, and falls back on its own classes only when that failed', () => {
    expect(fixedClasses(at(2014, [1, 2, 3, 4]), undefined)).toBeUndefined();
    expect(fixedClasses(at(2014, [1, 2, 3, 4]), undefined, true)?.breaks).toEqual([1, 2, 3, 4]);
    expect(fixedClasses(undefined, at(2024, [10, 20, 30, 40]))).toBeUndefined();
  });
});

describe('changeMap', () => {
  const herd = (values: Record<string, number | null>) => ({ unit: 'head', variable: 'bovino', breaks: null, values });
  const crop = (values: Record<string, number | null>) => ({ unit: 'ha', breaks: null, values });

  it('leaves a municipality missing from either year without a value, never a fall to zero', () => {
    const map = changeMap(herd({ a: 10, b: 10, c: null, d: 4 }), herd({ a: 15, b: null, c: 7, d: 0 }));
    expect(map.values).toEqual({ a: 5, b: null, c: null, d: -4 });
  });

  it('reads a crop zero as missing: the map cannot tell it from an answer that never came', () => {
    expect(changeMap(crop({ a: 10, b: 0 }), crop({ a: 0, b: 10 })).values).toEqual({ a: null, b: null });
  });

  it('cuts five classes, the same distance up and down, on round limits', () => {
    const last = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`m${i}`, (i % 2 ? 1 : -1) * (i + 1) * 10 + 5000]));
    const first = Object.fromEntries(Object.keys(last).map((k) => [k, 5000]));
    const map = changeMap(herd(first), herd(last));
    expect(map.limits).toEqual([300, 800]);
    const fill = changeFillFor(map);
    expect(fill('m99')).toBe(CHANGE_COLORS.up2); // +1000
    expect(fill('m49')).toBe(CHANGE_COLORS.up1); // +500
    expect(fill('m0')).toBe(CHANGE_COLORS.same); // −10
    expect(fill('m48')).toBe(CHANGE_COLORS.down1); // −490
    expect(fill('m98')).toBe(CHANGE_COLORS.down2); // −990
    expect(fill('elsewhere')).toBe(NO_DATA_FILL);
    expect(changeLegendRows(map).map((r) => r.kind)).toEqual(['up2', 'up1', 'same', 'down1', 'down2', 'novalue']);
  });

  it('only says rose, same or fell when too few changed to cut classes', () => {
    const map = changeMap(herd({ a: 1, b: 2, c: 3 }), herd({ a: 5, b: 2, c: 1 }));
    expect(map.limits).toBeNull();
    expect(['a', 'b', 'c'].map(changeFillFor(map))).toEqual([CHANGE_COLORS.up1, CHANGE_COLORS.same, CHANGE_COLORS.down1]);
    expect(changeLegendRows(map).map((r) => r.kind)).toEqual(['up1', 'same', 'down1', 'novalue']);
  });
});

describe('the card with nothing picked', () => {
  it('lists the largest, without zeros or blanks', () => {
    expect(largest({ a: 1, b: 9, c: null, d: 0, e: 5 }, 5)).toEqual([{ code: 'b', value: 9 }, { code: 'e', value: 5 }, { code: 'a', value: 1 }]);
  });
  it('lists who grew and who fell most', () => {
    expect(movers({ a: 1, b: 9, c: null, d: -3, e: -8, f: 0, g: 4, h: 2 }, 3)).toEqual({
      up: [{ code: 'b', value: 9 }, { code: 'g', value: 4 }, { code: 'h', value: 2 }],
      down: [{ code: 'e', value: -8 }, { code: 'd', value: -3 }],
    });
  });
});
