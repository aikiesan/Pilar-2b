/** One herd, aquaculture, urban-waste or planted-forest variable, classed for the scope in view. */
import { act, renderHook } from '@testing-library/react';
import { useFeedstockView } from './useFeedstockView';

const mockFeed = jest.fn();
const mockLand = jest.fn();
const mockSeries = jest.fn();
let mockAccess = 'sign_in';
jest.mock('@/features/monitor/api/queries', () => ({ useFeedstockMap: (r: unknown) => mockFeed(r), useFeedstockSeries: (r: unknown) => mockSeries(r) }));
jest.mock('@/hooks/useGeospatialData', () => ({ useMunicipalityLandCover: (y: number, on: boolean) => mockLand(y, on) }));
jest.mock('@/lib/mapToolAccess', () => ({ useMapToolAccess: () => mockAccess }));

const none = { data: undefined, isLoading: false, error: null };
const land = {
  available: true, source: 'MapBiomas Collection 11', unit: 'ha', year: 2025, years: [2024, 2025], groups: ['forest', 'silviculture'],
  data: { '3500105': [9, 10], '3100104': [9, 7] },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAccess = 'sign_in';
  mockSeries.mockReturnValue(none);
  mockFeed.mockImplementation((r) => (r ? { ...none, data: { variable: r.variable, year: 2024, years: [2023, 2024], values: {} } } : none));
  mockLand.mockImplementation((_y, on) => (on ? { ...none, data: land } : none));
  window.history.replaceState(null, '', '/map?scope=sp');
});

describe('useFeedstockView', () => {
  it('asks for the state in view, and for the country in Brasil', () => {
    const { result, rerender } = renderHook(({ uf }) => useFeedstockView(true, 'feed=bovino', uf), { initialProps: { uf: 'SP' as 'SP' | undefined } });
    expect(mockFeed).toHaveBeenCalledWith({ variable: 'bovino', uf: 'SP' });
    expect(result.current.active).toBe(true);
    rerender({ uf: undefined });
    expect(mockFeed).toHaveBeenCalledWith({ variable: 'bovino', uf: undefined });
  });

  it('asks for a region by its name, and offers planted forest in no place but SP and MG', () => {
    mockAccess = 'allowed';
    const { result } = renderHook(() => useFeedstockView(true, 'feed=bovino', 'nordeste'));
    expect(mockFeed).toHaveBeenCalledWith({ variable: 'bovino', region: 'nordeste' });
    expect(result.current.off).toEqual({ silviculture: 'scope' });
    const forest = renderHook(() => useFeedstockView(true, 'feed=silviculture', 'PR'));
    expect(forest.result.current.off).toEqual({ silviculture: 'scope' });
    expect(forest.result.current.active).toBe(false);
    expect(mockLand).not.toHaveBeenCalledWith(expect.anything(), true);
  });

  it('paints planted forest from the land cover for a signed-in reader, in the state in view', () => {
    mockAccess = 'allowed';
    const { result } = renderHook(() => useFeedstockView(true, 'scope=sp', 'SP'));
    expect(result.current.off).toEqual({});
    act(() => result.current.set({ variable: 'silviculture', year: null }));
    expect(result.current.active).toBe(true);
    expect(result.current.data).toMatchObject({ unit: 'ha', year: 2025, values: { '3500105': 10 } });
    expect(result.current.years).toEqual([2024, 2025]);
    expect(mockFeed).not.toHaveBeenCalledWith(expect.objectContaining({ variable: 'silviculture' }));
    expect(window.location.search).toContain('feed=silviculture');
  });

  it('asks nothing for planted forest without an account, and says why', () => {
    const { result } = renderHook(() => useFeedstockView(true, 'feed=silviculture', 'SP'));
    expect(result.current.active).toBe(false);
    expect(result.current.off).toEqual({ silviculture: 'sign_in' });
    expect(mockLand).not.toHaveBeenCalledWith(expect.anything(), true);
  });

  it('keeps a shared planted-forest link while the account is checked, then paints it', () => {
    mockAccess = 'loading';
    window.history.replaceState(null, '', '/map?scope=sp&feed=silviculture&feed_year=2024');
    const { result, rerender } = renderHook(() => useFeedstockView(true, 'feed=silviculture&feed_year=2024', 'SP'));
    expect(result.current.pick.variable).toBe('silviculture');
    expect(result.current.off).toEqual({});
    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(mockLand).not.toHaveBeenCalledWith(expect.anything(), true);
    expect(window.location.search).toBe('?scope=sp&feed=silviculture&feed_year=2024');
    mockAccess = 'allowed';
    rerender();
    expect(result.current.data).toBeDefined();
    expect(result.current.pick).toEqual({ variable: 'silviculture', year: 2024 });
    expect(window.location.search).toContain('feed_year=2024');
  });

  it('says to sign in only once the check found no account', () => {
    mockAccess = 'loading';
    const { result, rerender } = renderHook(() => useFeedstockView(true, 'feed=silviculture', 'SP'));
    mockAccess = 'sign_in';
    rerender();
    expect(result.current.active).toBe(false);
    expect(result.current.off).toEqual({ silviculture: 'sign_in' });
  });

  it('has no planted forest in Brasil', () => {
    mockAccess = 'allowed';
    const { result } = renderHook(() => useFeedstockView(true, 'feed=silviculture', undefined));
    expect(result.current.active).toBe(false);
    expect(result.current.off).toEqual({ silviculture: 'scope' });
  });

  it('starts the change at the first year the state itself has a value in', () => {
    mockFeed.mockImplementation((r) => (r ? { ...none, data: { variable: r.variable, year: r.year ?? 2024, years: [2020, 2022, 2024], values: {} } } : none));
    mockSeries.mockReturnValue({ ...none, data: { points: [{ year: 2020, value: null }, { year: 2022, value: 5 }, { year: 2024, value: 6 }] } });
    const { result } = renderHook(() => useFeedstockView(true, 'feed=bovino', 'SP', { change: true, playing: false }));
    expect(mockSeries).toHaveBeenCalledWith({ variable: 'bovino', level: 'uf', code: 'SP' });
    expect(result.current.first).toMatchObject({ year: 2022 });
    expect(mockFeed).not.toHaveBeenCalledWith({ variable: 'bovino', year: 2020, uf: 'SP' });
  });
});
