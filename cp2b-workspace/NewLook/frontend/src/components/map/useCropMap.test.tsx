/**
 * The Biomass Monitor bar's view in São Paulo and Minas Gerais: no crop until
 * one is picked (the biogas view stays), nothing asked of the Monitor until the
 * bar is used, PAM at municipality level only, and the pick kept in the URL.
 */
import { act, renderHook } from '@testing-library/react';
import { useCropMap } from './useCropMap';

const mockReleases = jest.fn();
const mockCrops = jest.fn();
const mockMapValues = jest.fn();
const answer = (data: unknown) => ({ data, isLoading: false, error: null, refetch: jest.fn() });

jest.mock('@/features/monitor/api/queries', () => ({
  useReleases: (enabled: boolean) => mockReleases(enabled),
  useCrops: (release: number | null) => mockCrops(release),
  useMapValues: (release: number | null, request: unknown) => mockMapValues(release, request),
}));

const releases = jest.requireActual('@/features/monitor/__fixtures__/releases.json');
const crops = jest.requireActual('@/features/monitor/__fixtures__/crops.json');

beforeEach(() => {
  jest.clearAllMocks();
  mockReleases.mockImplementation((enabled: boolean) => answer(enabled ? releases : undefined));
  mockCrops.mockImplementation((release: number | null) => answer(release === null ? undefined : crops));
  mockMapValues.mockImplementation(() => answer(undefined));
  window.history.replaceState(null, '', '/map?scope=sp&mode=choropleth');
});

describe('useCropMap', () => {
  it('starts on no crop and asks the Monitor for nothing (SP first load stays light)', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp'));
    expect(result.current.active).toBe(false);
    expect(result.current.pick.crop).toBeNull();
    expect(mockReleases).not.toHaveBeenCalledWith(true);
    expect(mockMapValues).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ crop: expect.any(String) }));
    expect(window.location.search).toBe('?scope=sp&mode=choropleth');
  });

  it('loads the crop list once the bar is opened, still painting nothing', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp'));
    act(() => result.current.open());
    expect(mockReleases).toHaveBeenLastCalledWith(true);
    expect(result.current.crops.length).toBeGreaterThan(0);
    expect(result.current.active).toBe(false);
  });

  it('paints a picked crop: PAM, municipality level, its last full year, written into the URL', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp'));
    act(() => result.current.update({ crop: 'sugarcane' }));
    expect(result.current.active).toBe(true);
    expect(result.current.pick).toEqual({ crop: 'sugarcane', qty: 'area', year: 2024 });
    expect(mockMapValues).toHaveBeenLastCalledWith(4, {
      crop: 'sugarcane', metric: 'area', source: 'pam', year: 2024, level: 'municipality',
    });
    const params = new URLSearchParams(window.location.search);
    expect(params.get('crop')).toBe('sugarcane');
    expect(params.get('qty')).toBe('area');
    expect(params.get('year')).toBe('2024');
    // /map's own parameters stay; the Monitor's Brazil-only ones are not written in SP.
    expect(params.get('scope')).toBe('sp');
    expect(params.has('source') || params.has('level')).toBe(false);
  });

  it('reopens a shared crop link painted', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp&crop=coffee&qty=production&year=2023'));
    expect(result.current.active).toBe(true);
    expect(result.current.pick).toEqual({ crop: 'coffee', qty: 'production', year: 2023 });
  });

  it('clears back to the biogas view and out of the URL', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp'));
    act(() => result.current.update({ crop: 'sugarcane' }));
    act(() => result.current.clear());
    expect(result.current.active).toBe(false);
    const params = new URLSearchParams(window.location.search);
    expect(params.has('crop') || params.has('qty') || params.has('year')).toBe(false);
  });

  it('does nothing at all with the Monitor switched off', () => {
    const { result } = renderHook(() => useCropMap(false, 'scope=sp&crop=coffee'));
    act(() => result.current.open());
    expect(result.current.active).toBe(false);
    expect(mockReleases).not.toHaveBeenCalledWith(true);
  });
});
