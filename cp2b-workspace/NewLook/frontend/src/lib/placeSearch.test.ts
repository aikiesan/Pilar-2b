import { searchPlaces, type PlaceMunicipality } from './placeSearch';

const city = (code: string, name: string): PlaceMunicipality => ({ code, name });
const CITIES = [
  city('3550308', 'São Paulo'), city('4113700', 'Londrina'), city('2408508', 'Paraná'),
  city('2201903', 'Bom Jesus'), city('2401701', 'Bom Jesus'), city('4302303', 'Bom Jesus'), city('5203500', 'Bom Jesus de Goiás'), city('3107307', 'Bom Jesus da Penha'),
  city('3509502', 'Campinas'), city('3509700', 'Campos do Jordão'), city('3509452', 'Campina do Monte Alegre'),
  city('3526902', 'Limeira'), city('5300108', 'Brasília'), city('3548500', 'Santos'),
];
const NAMES = { country: 'Brasil', regions: { norte: 'Norte', nordeste: 'Nordeste', 'centro-oeste': 'Centro-Oeste', sudeste: 'Sudeste', sul: 'Sul' } };
const find = (query: string) => {
  const { places, municipalities } = searchPlaces(query, CITIES, NAMES);
  return { places: places.map((p) => `${p.kind}:${p.scope}`), cities: municipalities.map((m) => m.code) };
};

describe('searchPlaces', () => {
  it('finds the four levels by name, without accents', () => {
    expect(find('brasil').places).toEqual(['country:BR']);
    expect(find('nordeste').places).toEqual(['region:nordeste']);
    expect(find('parana').places).toEqual(['state:41']);
    expect(find('londrina').cities).toEqual(['4113700']);
  });

  it('gives the state before the city that shares its name', () => {
    expect(find('sao paulo')).toEqual({ places: ['state:35'], cities: ['3550308'] });
  });

  it('finds a state by its two letters first, and by its code', () => {
    expect(find('pr').places[0]).toBe('state:41');
    expect(find('se').places[0]).toBe('state:28');
    expect(find('41').places).toEqual(['state:41']);
    expect(find('41').cities).toEqual(['4113700']);
  });

  it('puts the exact name before the names that only start with it', () => {
    expect(find('para').places.slice(0, 1)).toEqual(['state:15']);
    expect(find('para').places).toEqual(expect.arrayContaining(['state:41', 'state:25']));
    expect(find('bom jesus').cities).toEqual(['2201903', '2401701', '4302303', '3107307', '5203500']);
  });

  it('finds a word inside a name, and nothing from the middle of a word', () => {
    expect(find('oeste').places).toEqual(['region:centro-oeste']);
    expect(find('grande').places).toEqual(['state:24', 'state:43']);
    expect(find('grosso').places).toEqual(['state:51', 'state:50']);
    expect(find('meira').cities).toEqual([]);
    expect(find('jordao').cities).toEqual(['3509700']);
  });

  it('finds a municipality by its code, and by its name with the state', () => {
    expect(find('3548500').cities).toEqual(['3548500']);
    expect(find('bom jesus rs').cities).toEqual(['4302303']);
    expect(find('Bom Jesus/PI').cities).toEqual(['2201903']);
  });

  it('answers nothing for nothing, and for a name that is not there', () => {
    expect(find('  ')).toEqual({ places: [], cities: [] });
    expect(find('atlantida')).toEqual({ places: [], cities: [] });
  });

  it('finds a place by its name in the page’s language too', () => {
    const { places } = searchPlaces('northeast', [], { country: 'Brazil', regions: { ...NAMES.regions, nordeste: 'Northeast' } });
    expect(places.map((p) => p.scope)).toEqual(['nordeste']);
    expect(searchPlaces('brasil', [], { ...NAMES, country: 'Brazil' }).places.map((p) => p.scope)).toEqual(['BR']);
  });

  it('offers only what the map can open while the Monitor is off', () => {
    const { places } = searchPlaces('s', CITIES, NAMES, ['35', '31']);
    expect(places.map((p) => p.scope)).toEqual(['35']);
  });
});
