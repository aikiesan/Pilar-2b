/**
 * /map's Brazil view: the Monitor's request order (releases → crops → view),
 * the view fitted to the release, and the URL written into /map's own query.
 * The Monitor's queries are stubbed with the captured synthetic samples.
 */
import { act, renderHook } from '@testing-library/react';
import { useBrazilView } from './useBrazilView';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const mockReleases = jest.fn();
const mockCrops = jest.fn();
const mockGeometry = jest.fn();
const mockMapValues = jest.fn();
const answer = (data: unknown) => ({ data, isLoading: false, error: null, refetch: jest.fn() });

jest.mock('@/features/monitor/api/queries', () => ({
  useReleases: (enabled: boolean) => mockReleases(enabled),
  useCrops: (release: number | null) => mockCrops(release),
  useGeometry: (release: number | null, level: string) => mockGeometry(release, level),
  useAreas: (release: number | null) => answer(release === null ? undefined : { areas: [] }),
  useMapValues: (release: number | null, request: unknown) => mockMapValues(release, request),
  useTimeseries: () => ({ data: undefined, isLoading: false }),
}));

const releases = jest.requireActual('@/features/monitor/__fixtures__/releases.json');
const crops = jest.requireActual('@/features/monitor/__fixtures__/crops.json');
const ufGeometry = jest.requireActual('@/features/monitor/__fixtures__/geometry_level_uf.json');

beforeEach(() => {
  jest.clearAllMocks();
  mockReleases.mockImplementation((enabled: boolean) => answer(enabled ? releases : undefined));
  mockCrops.mockImplementation((release: number | null) => answer(release === null ? undefined : crops));
  mockGeometry.mockImplementation((release: number | null, level: string) =>
    answer(release === null ? undefined : level === 'uf' ? ufGeometry : { features: [] }),
  );
  mockMapValues.mockImplementation(() => answer(undefined));
  window.history.replaceState(null, '', '/map?scope=br&mode=choropleth');
});

describe('useBrazilView', () => {
  it('asks for nothing and writes nothing while the scope is SP or MG', () => {
    const { result } = renderHook(() => useBrazilView(false, 'scope=sp'));
    expect(mockReleases).toHaveBeenCalledWith(false);
    expect(mockCrops).toHaveBeenCalledWith(null);
    expect(mockMapValues).toHaveBeenCalledWith(null, null);
    expect(result.current.release).toBeNull();
    expect(result.current.selectedCode).toBeNull();
    expect(window.location.search).toBe('?scope=br&mode=choropleth');
  });

  it('fits the view to the release and writes it into the URL, keeping /map parameters', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br'));
    // The current release (4) is the key of every other request.
    expect(result.current.release).toBe(4);
    expect(mockCrops).toHaveBeenCalledWith(4);
    // The default year is the crop's last year that is not preliminary (2025 is, in release 4).
    expect(result.current.state.year).toBe(2024);
    // Brasil on /map opens on cana, área, the latest full year (spec 2026-12-10).
    expect(mockMapValues).toHaveBeenLastCalledWith(4, {
      crop: 'sugarcane', metric: 'area', source: 'pam', year: 2024, level: 'municipality',
    });
    const params = new URLSearchParams(window.location.search);
    expect(params.get('scope')).toBe('br');
    expect(params.get('mode')).toBe('choropleth');
    expect(params.get('crop')).toBe('sugarcane');
    expect(params.get('qty')).toBe('area');
    expect(params.get('year')).toBe('2024');
    expect(result.current.synthetic).toBe(true);
  });

  it('paints the satellite’s area when the link asks for it, for area only', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br&crop=soybean&source=mapbiomas'));
    expect(result.current.state).toMatchObject({ source: 'mapbiomas', display: 'fill' });
    act(() => result.current.update({ qty: 'production' }));
    expect(result.current.state.source).toBe('pam');
    const corn = renderHook(() => useBrazilView(true, 'scope=br&crop=corn_1st&source=mapbiomas'));
    expect(corn.result.current.state.source).toBe('pam');
  });

  it('paints PAM, filled, on /map even when the link asks for the ratio or dots', () => {
    // The Monitor page keeps every source and display.
    for (const query of ['source=ratio', 'display=dots']) {
      const { result } = renderHook(() => useBrazilView(true, `scope=br&crop=soybean&${query}`));
      expect(result.current.state).toMatchObject({ source: 'pam', display: 'fill' });
    }
  });

  it('reads the view from the link it opened with', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br&crop=sugarcane&qty=production&level=uf&year=2020'));
    expect(result.current.state).toMatchObject({ crop: 'sugarcane', qty: 'production', level: 'uf', year: 2020 });
  });

  it('selects a unit the geometry knows, writes it as area, and clears it', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br&level=uf'));
    const code = ufGeometry.features[0].properties.code as string;

    act(() => result.current.update({ area: code }));
    expect(result.current.selectedCode).toBe(code);
    expect(result.current.selectedArea?.code).toBe(code);
    expect(new URLSearchParams(window.location.search).get('area')).toBe(code);

    act(() => result.current.update({ area: null }));
    expect(result.current.selectedCode).toBeNull();
    expect(new URLSearchParams(window.location.search).has('area')).toBe(false);
  });

  it('never selects a code the geometry does not have', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br&level=uf&area=ZZ'));
    expect(result.current.selectedCode).toBeNull();
  });

  it('keeps an unavailable residue out of the view (resolveState)', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br'));
    act(() => result.current.update({ qty: 'residue' }));
    // Soybean has no residue in this release: the view stays on area.
    expect(result.current.state.qty).toBe('area');
  });

  it('hides and shows legend classes', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br'));
    act(() => result.current.toggleClass('q5'));
    expect(result.current.hidden.has('q5')).toBe(true);
    act(() => result.current.toggleClass('q5'));
    expect(result.current.hidden.has('q5')).toBe(false);
    act(() => result.current.toggleClass('q1'));
    act(() => result.current.showAllClasses());
    expect(result.current.hidden.size).toBe(0);
  });
});
