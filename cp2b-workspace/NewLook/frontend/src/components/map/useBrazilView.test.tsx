/**
 * /map's Brazil view: the Monitor's request order (releases → crops → view),
 * the view fitted to the release, and the URL written into /map's own query.
 * The Monitor's queries are stubbed with the captured synthetic samples.
 */
import { act, renderHook } from '@testing-library/react';
import type { MapResponse } from '@/features/monitor/api/types';
import { useBrazilView } from './useBrazilView';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const mockReleases = jest.fn();
const mockCrops = jest.fn();
const mockGeometry = jest.fn();
const mockMapValues = jest.fn();
const mockPlaceCrops = jest.fn();
const answer = (data: unknown) => ({ data, isLoading: false, error: null, refetch: jest.fn() });

jest.mock('@/features/monitor/api/queries', () => ({
  useReleases: (enabled: boolean) => mockReleases(enabled),
  useCrops: (release: number | null) => mockCrops(release),
  useGeometry: (release: number | null, level: string) => mockGeometry(release, level),
  useAreas: (release: number | null) => answer(release === null ? undefined : { areas: [] }),
  useMapValues: (release: number | null, request: unknown) => mockMapValues(release, request),
  usePlaceCrops: (release: number | null, place: string | undefined) => mockPlaceCrops(release, place),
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
  mockPlaceCrops.mockImplementation(() => answer(undefined));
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

  it('paints filled on /map even when the link asks for dots', () => {
    // The Monitor page keeps every display.
    const { result } = renderHook(() => useBrazilView(true, 'scope=br&crop=soybean&display=dots'));
    expect(result.current.state).toMatchObject({ source: 'pam', display: 'fill' });
  });

  it('paints the ratio of the two areas, for area only and for a crop both sources have', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br&crop=soybean&source=ratio'));
    expect(result.current.state.source).toBe('ratio');
    expect(mockMapValues).toHaveBeenCalledWith(4, expect.objectContaining({ crop: 'soybean', metric: 'area', source: 'ratio' }));
    expect(new URLSearchParams(window.location.search).get('source')).toBe('ratio');
    act(() => result.current.update({ qty: 'production' }));
    expect(result.current.state.source).toBe('pam');
    const corn = renderHook(() => useBrazilView(true, 'scope=br&crop=corn_1st&source=ratio'));
    expect(corn.result.current.state.source).toBe('pam');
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

  it('names a 0 of a crop as zero or not reported on hover, as it is drawn, and keeps a ratio of 0', () => {
    const { result } = renderHook(() => useBrazilView(true, 'scope=br&level=uf'));
    const map = (unit: string) => ({ unit, values: { SP: 0, MT: null, PR: 5 } }) as unknown as MapResponse;
    const said = (code: string, unit = 'ha') => result.current.tooltip(code, map(unit)).split(': ')[1];
    expect(said('SP')).toBe('zero ou não informado');
    expect(said('SP')).toBe(said('MT'));
    expect(said('PR')).toBe('5 ha');
    expect(said('SP', '1')).toMatch(/^0/);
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

  describe('narrowed to a state or a region', () => {
    const unit = (level: string, code: string, cd_uf: string, uf: string) => ({ type: 'Feature', geometry: null, properties: { level, code, cd_uf, uf, name: code } });
    const CITIES = { level: 'municipality', features: [unit('municipality', '4113700', '41', 'PR'), unit('municipality', '4205407', '42', 'SC'), unit('municipality', '3550308', '35', 'SP')] };
    const inPlace = (over: Record<string, { years: [number, number] | null; area_ha: number | null; sources?: unknown }> = {}) => ({
      year: 2024,
      crops: crops.crops.map((c: { code: string }) => ({ code: c.code, ...(over[c.code] ?? { years: [2018, 2025], area_ha: 1 }) })),
    });
    const lastRequest = () => mockMapValues.mock.calls[mockMapValues.mock.calls.length - 1][1];

    beforeEach(() => {
      mockGeometry.mockImplementation((release: number | null, level: string) => answer(release === null ? undefined : level === 'uf' ? ufGeometry : CITIES));
      mockPlaceCrops.mockImplementation((release: number | null, place?: string) => answer(release === null || !place ? undefined : inPlace()));
    });

    it('asks for the state alone, by municipality, and draws only its municipalities', () => {
      const { result } = renderHook(() => useBrazilView(true, 'scope=pr&crop=soybean&level=uf', undefined, '41'));
      expect(mockPlaceCrops).toHaveBeenLastCalledWith(4, 'PR');
      expect(lastRequest()).toEqual({ crop: 'soybean', metric: 'area', source: 'pam', year: 2024, level: 'municipality', uf: 'PR' });
      expect(result.current.geometry.data?.features.map((f) => f.properties.code)).toEqual(['4113700']);
      expect(result.current.states.data?.features.map((f) => f.properties.code)).toEqual(['PR']);
    });

    it('asks for a region by its name', () => {
      const { result } = renderHook(() => useBrazilView(true, 'scope=sul&crop=soybean', undefined, 'sul'));
      expect(lastRequest()).toMatchObject({ region: 'sul', level: 'municipality' });
      expect(result.current.geometry.data?.features.map((f) => f.properties.code)).toEqual(['4113700', '4205407']);
      expect(result.current.states.data?.features.map((f) => f.properties.code).sort()).toEqual(['PR', 'RS', 'SC']);
    });

    it('keeps the division Brasil had for the way back', () => {
      const { result, rerender } = renderHook(({ scope }) => useBrazilView(true, 'scope=br&crop=soybean&level=uf', undefined, scope), { initialProps: { scope: 'BR' } });
      expect(result.current.state.level).toBe('uf');
      rerender({ scope: '41' });
      expect(result.current.state.level).toBe('municipality');
      act(() => result.current.update({ year: 2020 }));
      rerender({ scope: 'BR' });
      expect(result.current.state).toMatchObject({ level: 'uf', year: 2020 });
    });

    it('waits to know what the place grows before asking for a map or writing the link', () => {
      mockPlaceCrops.mockImplementation(() => ({ ...answer(undefined), isLoading: true }));
      const { rerender } = renderHook(() => useBrazilView(true, 'scope=ap&crop=cotton', undefined, '16'));
      expect(lastRequest()).toBeNull();
      expect(window.location.search).toBe('?scope=br&mode=choropleth');
      mockPlaceCrops.mockImplementation(() => answer(inPlace({ cotton: { years: null, area_ha: null }, soybean: { years: [2018, 2025], area_ha: 90 } })));
      rerender();
      expect(lastRequest()).toMatchObject({ crop: 'soybean', uf: 'AP' });
      expect(new URLSearchParams(window.location.search).get('crop')).toBe('soybean');
    });

    it('opens the crop with the largest area where the place has none of the reader’s, greys what it lacks, and gives the reader’s back', () => {
      mockPlaceCrops.mockImplementation((_r, place) => answer(!place ? undefined : place === 'AP' ? inPlace({ cotton: { years: null, area_ha: null }, rice: { years: [2018, 2025], area_ha: 500 } }) : inPlace()));
      const { result, rerender } = renderHook(({ scope }) => useBrazilView(true, 'crop=cotton', undefined, scope), { initialProps: { scope: 'BR' } });
      rerender({ scope: '16' });
      expect(result.current.state.crop).toBe('rice');
      expect([...result.current.missingCrops]).toEqual(['cotton']);
      rerender({ scope: '41' });
      expect(result.current.state.crop).toBe('cotton');
      expect(result.current.missingCrops.size).toBe(0);
    });

    it('keeps the reader’s crop chosen through a pick made while another stood in for it', () => {
      mockPlaceCrops.mockImplementation((_r, place) => answer(!place ? undefined : place === 'AP' ? inPlace({ cotton: { years: null, area_ha: null } }) : inPlace()));
      const { result, rerender } = renderHook(({ scope }) => useBrazilView(true, 'crop=cotton', undefined, scope), { initialProps: { scope: '16' } });
      expect(result.current.state.crop).not.toBe('cotton');
      act(() => result.current.update({ area: '4113700' }));
      rerender({ scope: '41' });
      expect(result.current.state).toMatchObject({ crop: 'cotton', area: '4113700' });
    });

    it('offers the years the place has the crop in, and opens on the last of them', () => {
      mockPlaceCrops.mockImplementation(() => answer(inPlace({ cotton: { years: [2018, 2019], area_ha: null } })));
      const { result } = renderHook(() => useBrazilView(true, 'crop=cotton&year=2024', undefined, '28'));
      expect(result.current.state).toMatchObject({ crop: 'cotton', year: 2019 });
      expect(result.current.years).toEqual([2018, 2019]);
    });

    describe('with the years of each source', () => {
      const cotton = (mapbiomas: [number, number] | null) =>
        answer(inPlace({ cotton: { years: [2018, 2025], area_ha: 1, sources: { pam: [2018, 2025], mapbiomas } } }));

      it('opens the satellite on its own last year there, and gives the declared years back', () => {
        mockPlaceCrops.mockImplementation(() => cotton([2020, 2021]));
        const { result } = renderHook(() => useBrazilView(true, 'crop=cotton&source=mapbiomas&year=2024', undefined, '41'));
        expect(result.current.state).toMatchObject({ crop: 'cotton', source: 'mapbiomas', year: 2021 });
        expect(result.current.years).toEqual([2020, 2021]);
        expect(lastRequest()).toMatchObject({ source: 'mapbiomas', year: 2021 });
        act(() => result.current.update({ source: 'pam' }));
        expect(result.current.years.at(-1)).toBe(2024);
      });

      it('offers no ratio where the two share no year, and keeps the crop on its declared area', () => {
        mockPlaceCrops.mockImplementation(() =>
          answer(inPlace({
            cotton: { years: [2018, 2025], area_ha: 1, sources: { pam: [2022, 2025], mapbiomas: [2018, 2020] } },
            soybean: { years: [2018, 2025], area_ha: 9, sources: { pam: [2018, 2025], mapbiomas: [2018, 2025] } },
          })));
        const { result } = renderHook(() => useBrazilView(true, 'crop=cotton&source=ratio&year=2024', undefined, '41'));
        expect(result.current.state).toMatchObject({ crop: 'cotton', source: 'pam', year: 2024 });
        expect(result.current.hasSatellite).toBe(true);
        expect(result.current.hasRatio).toBe(false);
        act(() => result.current.update({ crop: 'soybean' }));
        expect(result.current.hasRatio).toBe(true);
      });

      it('keeps the crop when the only year they share is preliminary and hidden', () => {
        mockPlaceCrops.mockImplementation(() =>
          answer(inPlace({
            cotton: { years: [2018, 2025], area_ha: 1, sources: { pam: [2018, 2025], mapbiomas: [2025, 2025] } },
            soybean: { years: [2018, 2025], area_ha: 9, sources: { pam: [2018, 2025], mapbiomas: [2018, 2025] } },
          })));
        const { result } = renderHook(() => useBrazilView(true, 'crop=cotton&source=ratio&year=2024', undefined, '41'));
        expect(result.current.state).toMatchObject({ crop: 'cotton', source: 'pam', year: 2024 });
        expect(result.current.hasRatio).toBe(false);
      });

      it('shows the declared area where the satellite never saw the crop, and does not offer it', () => {
        mockPlaceCrops.mockImplementation(() => cotton(null));
        const { result } = renderHook(() => useBrazilView(true, 'crop=cotton&source=mapbiomas&year=2024', undefined, '41'));
        expect(result.current.state).toMatchObject({ crop: 'cotton', source: 'pam', year: 2024 });
        expect(result.current.hasSatellite).toBe(false);
      });
    });

    it('counts a crop with only preliminary years as missing until those are shown', () => {
      mockPlaceCrops.mockImplementation(() => answer(inPlace({ coffee: { years: [2025, 2025], area_ha: null } })));
      const { result } = renderHook(() => useBrazilView(true, 'crop=soybean', undefined, '14'));
      expect(result.current.missingCrops.has('coffee')).toBe(true);
      act(() => result.current.update({ prelim: true }));
      expect(result.current.missingCrops.has('coffee')).toBe(false);
    });

    it('keeps the reader’s crop when the list of the place’s crops fails', () => {
      mockPlaceCrops.mockImplementation(() => ({ ...answer(undefined), error: new Error('down') }));
      const { result } = renderHook(() => useBrazilView(true, 'crop=cotton', undefined, '16'));
      expect(lastRequest()).toMatchObject({ crop: 'cotton', uf: 'AP' });
      expect(result.current.missingCrops.size).toBe(0);
    });

    it('picks the municipality an old ?m= link names, and never one of another place', () => {
      const { result } = renderHook(() => useBrazilView(true, 'm=4113700', undefined, '41'));
      expect(result.current.selectedCode).toBe('4113700');
      expect(new URLSearchParams(window.location.search).get('area')).toBe('4113700');
      const other = renderHook(() => useBrazilView(true, 'scope=pr&area=4205407', undefined, '41'));
      expect(other.result.current.selectedCode).toBeNull();
      expect(new URLSearchParams(window.location.search).has('area')).toBe(false);
    });
  });
});
