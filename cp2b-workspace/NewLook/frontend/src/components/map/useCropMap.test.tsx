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
const mockPlaceCrops = jest.fn();
const answer = (data: unknown) => ({ data, isLoading: false, error: null, refetch: jest.fn() });

jest.mock('@/features/monitor/api/queries', () => ({
  useReleases: (enabled: boolean) => mockReleases(enabled),
  useCrops: (release: number | null) => mockCrops(release),
  useMapValues: (release: number | null, request: unknown) => mockMapValues(release, request),
  usePlaceCrops: (release: number | null, place: string | undefined) => mockPlaceCrops(release, place),
  useTimeseries: () => ({ data: undefined, isLoading: false }),
}));

const releases = jest.requireActual('@/features/monitor/__fixtures__/releases.json');
const crops = jest.requireActual('@/features/monitor/__fixtures__/crops.json');

beforeEach(() => {
  jest.clearAllMocks();
  mockReleases.mockImplementation((enabled: boolean) => answer(enabled ? releases : undefined));
  mockCrops.mockImplementation((release: number | null) => answer(release === null ? undefined : crops));
  mockMapValues.mockImplementation(() => answer(undefined));
  mockPlaceCrops.mockImplementation(() => ({ ...answer(undefined), error: new Error('down') }));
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
    expect(result.current.pick).toEqual({ crop: 'sugarcane', qty: 'area', year: 2024, source: 'pam' });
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

  describe('with the years of the state', () => {
    const cotton = (mapbiomas: [number, number] | null) =>
      answer({ year: 2024, crops: [{ code: 'cotton', years: [2018, 2025], area_ha: 1, sources: { pam: [2018, 2025], mapbiomas } }] });
    const link = 'scope=sp&crop=cotton&source=mapbiomas&year=2024';
    const asked = () => mockMapValues.mock.calls.map(([, r]) => r).filter(Boolean);

    it('opens the satellite on its last year in the state', () => {
      mockPlaceCrops.mockImplementation(() => cotton([2020, 2021]));
      const { result } = renderHook(() => useCropMap(true, link, 'SP'));
      expect(mockPlaceCrops).toHaveBeenLastCalledWith(4, 'SP');
      expect(result.current.pick).toEqual({ crop: 'cotton', qty: 'area', year: 2021, source: 'mapbiomas' });
      expect(result.current.years).toEqual([2020, 2021]);
      expect(new URLSearchParams(window.location.search).get('year')).toBe('2021');
    });

    it('shows the declared area where the satellite never saw the crop', () => {
      mockPlaceCrops.mockImplementation(() => cotton(null));
      const { result } = renderHook(() => useCropMap(true, link, 'SP'));
      expect(result.current.pick).toMatchObject({ source: 'pam', year: 2024 });
      expect(result.current.hasSatellite).toBe(false);
    });

    it('asks for no map and writes no year until it knows them, and for nothing before a crop is picked', () => {
      mockPlaceCrops.mockImplementation(() => ({ ...answer(undefined), isLoading: true }));
      renderHook(() => useCropMap(true, link, 'SP'));
      expect(asked()).toEqual([]);
      expect(window.location.search).toBe('?scope=sp&mode=choropleth');
      mockPlaceCrops.mockClear();
      renderHook(() => useCropMap(true, 'scope=sp', 'SP'));
      expect(mockPlaceCrops).not.toHaveBeenCalledWith(expect.anything(), 'SP');
    });
  });

  it('reopens a shared crop link painted', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp&crop=coffee&qty=production&year=2023'));
    expect(result.current.active).toBe(true);
    expect(result.current.pick).toEqual({ crop: 'coffee', qty: 'production', year: 2023, source: 'pam' });
  });

  it('asks for the classes of the state in view', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=mg', 'MG'));
    act(() => result.current.update({ crop: 'sugarcane' }));
    expect(mockMapValues).toHaveBeenLastCalledWith(4, expect.objectContaining({ crop: 'sugarcane', uf: 'MG' }));
  });

  it('measures the area by satellite on request, and says so in the link', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp', 'SP'));
    act(() => result.current.update({ crop: 'sugarcane' }));
    expect(result.current.hasSatellite).toBe(true);
    act(() => result.current.update({ source: 'mapbiomas' }));
    expect(result.current.pick.source).toBe('mapbiomas');
    expect(mockMapValues).toHaveBeenLastCalledWith(4, expect.objectContaining({ source: 'mapbiomas', metric: 'area' }));
    expect(new URLSearchParams(window.location.search).get('source')).toBe('mapbiomas');
    // The satellite counts area only: production is the declared one again.
    act(() => result.current.update({ qty: 'production' }));
    expect(result.current.hasSatellite).toBe(false);
    expect(mockMapValues).toHaveBeenLastCalledWith(4, expect.objectContaining({ source: 'pam', metric: 'production' }));
    expect(new URLSearchParams(window.location.search).has('source')).toBe(false);
  });

  it('keeps the declared area for a crop the satellite does not map', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp&crop=corn_1st&source=mapbiomas', 'SP'));
    expect(result.current.hasSatellite).toBe(false);
    expect(result.current.pick.source).toBe('pam');
    expect(mockMapValues).toHaveBeenLastCalledWith(4, expect.objectContaining({ crop: 'corn_1st', source: 'pam' }));
  });

  it('reopens a satellite link', () => {
    const { result } = renderHook(() => useCropMap(true, 'scope=sp&crop=soybean&source=mapbiomas', 'SP'));
    expect(result.current.pick.source).toBe('mapbiomas');
  });

  it('paints the ratio of the two areas, in the years both have, and says so in the link', () => {
    mockPlaceCrops.mockImplementation(() =>
      answer({ year: 2024, crops: [{ code: 'cotton', years: [2018, 2025], area_ha: 1, sources: { pam: [2019, 2025], mapbiomas: [2018, 2021] } }] }));
    const { result } = renderHook(() => useCropMap(true, 'scope=sp&crop=cotton&source=ratio&year=2024', 'SP'));
    expect(result.current.pick).toEqual({ crop: 'cotton', qty: 'area', year: 2021, source: 'ratio' });
    expect(result.current.years).toEqual([2019, 2020, 2021]);
    expect(mockMapValues).toHaveBeenCalledWith(4, expect.objectContaining({ source: 'ratio', metric: 'area', year: 2021 }));
    expect(new URLSearchParams(window.location.search).get('source')).toBe('ratio');
    // The ratio is of areas only.
    act(() => result.current.update({ qty: 'production' }));
    expect(result.current.pick.source).toBe('pam');
  });

  it('offers the ratio only where the two sources share a year', () => {
    const cotton = (mapbiomas: [number, number]) =>
      answer({ year: 2024, crops: [{ code: 'cotton', years: [2018, 2025], area_ha: 1, sources: { pam: [2022, 2025], mapbiomas } }] });
    mockPlaceCrops.mockImplementation(() => cotton([2018, 2020]));
    const { result, rerender } = renderHook(() => useCropMap(true, 'scope=sp&crop=cotton', 'SP'));
    expect([result.current.hasSatellite, result.current.hasRatio]).toEqual([true, false]);
    mockPlaceCrops.mockImplementation(() => cotton([2018, 2023]));
    rerender();
    expect(result.current.hasRatio).toBe(true);
  });

  it.each([
    ['a crop the satellite does not map', 'corn_1st', null],
    ['two sources that share no year there', 'cotton', { pam: [2022, 2025], mapbiomas: [2018, 2020] }],
  ])('has no ratio for %s', (_what, crop, sources) => {
    mockPlaceCrops.mockImplementation(() => answer({ year: 2024, crops: [{ code: crop, years: [2018, 2025], area_ha: 1, ...(sources && { sources }) }] }));
    const { result } = renderHook(() => useCropMap(true, `scope=sp&crop=${crop}&source=ratio`, 'SP'));
    expect(result.current.pick).toMatchObject({ crop, source: 'pam' });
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
