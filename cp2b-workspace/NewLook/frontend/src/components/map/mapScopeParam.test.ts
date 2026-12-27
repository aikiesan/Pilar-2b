import { SCOPE_BRAZIL } from '@/data/brazilStates';
import { isCp2bLink, parseScopeParam, scopeParamValue } from './mapScopeParam';

const q = (query: string) => new URLSearchParams(query);
const scopeOf = (query: string, brazil: boolean) => {
  const search = q(query);
  return parseScopeParam(search.get('scope'), search, brazil);
};

describe('parseScopeParam', () => {
  describe('with the Brazil scope switched off (production today)', () => {
    it('opens São Paulo when the link names no scope', () => {
      expect(scopeOf('', false)).toBe('35');
      expect(scopeOf('crop=soybean&area=5102504', false)).toBe('35');
    });

    it('sends br and brasil to São Paulo', () => {
      expect(scopeOf('scope=br', false)).toBe('35');
      expect(scopeOf('scope=brasil', false)).toBe('35');
    });

    it('keeps SP and MG as before', () => {
      expect(scopeOf('scope=sp', false)).toBe('35');
      expect(scopeOf('scope=mg', false)).toBe('31');
      expect(scopeOf('scope=31', false)).toBe('31');
      expect(scopeOf('scope=MG', false)).toBe('31');
    });

    it('sends the other places to São Paulo: without the Monitor they have nothing to show', () => {
      expect(scopeOf('scope=pr', false)).toBe('35');
      expect(scopeOf('scope=nordeste', false)).toBe('35');
      expect(scopeOf('m=4113700', false)).toBe('35');
    });
  });

  describe('with the Brazil scope switched on', () => {
    // São Paulo is the project's main view (Lucas, 2026-12-10): a bare /map opens it even
    // with Brazil on. Brazil is one click away in the scope menu, or ?scope=br.
    it('opens São Paulo when the link names no scope', () => {
      expect(scopeOf('', true)).toBe('35');
      // The Biomass Monitor bar writes crop, qty and year in SP too.
      expect(scopeOf('crop=soybean&qty=area&year=2024', true)).toBe('35');
    });

    // Every state is a place of its own since 2026-12-23 (Lucas approved the place search):
    // these links opened Brazil before, because only Brazil could show the unit.
    it('opens the state of a unit outside SP and MG', () => {
      expect(scopeOf('crop=soybean&qty=area&source=pam&year=2024&area=5102504', true)).toBe('51');
      expect(scopeOf('m=4113700', true)).toBe('41');
      expect(scopeOf('crop=soybean&level=uf&area=MT', true)).toBe('51');
    });

    it('keeps in Brazil what only Brazil draws: an intermediate region, or SP and MG as one state among 27', () => {
      expect(scopeOf('crop=soybean&level=rgint&area=5101', true)).toBe(SCOPE_BRAZIL);
      expect(scopeOf('crop=soybean&level=uf&area=SP', true)).toBe(SCOPE_BRAZIL);
      expect(scopeOf('area=9999999', true)).toBe(SCOPE_BRAZIL);
    });

    it('opens Brazil for br and brasil, in any case', () => {
      expect(scopeOf('scope=br', true)).toBe(SCOPE_BRAZIL);
      expect(scopeOf('scope=BR', true)).toBe(SCOPE_BRAZIL);
      expect(scopeOf('scope=Brasil', true)).toBe(SCOPE_BRAZIL);
    });

    it.each([
      ['mode=choropleth'],
      ['r=sugarcane,cattle'],
      ['type=agricultural'],
      ['metric=methane_m3'],
      ['a=siting'],
      ['tool=land&lat=-21.2&lng=-47.8'],
      ['q=Campinas'],
      ['m=3509502'],
    ])('opens an old CP2B link (%s) in São Paulo', (query) => {
      expect(scopeOf(query, true)).toBe('35');
    });

    it('opens an old link to a Minas Gerais municipality in the MG pilot, with or without Brazil', () => {
      expect(scopeOf('m=3106200', true)).toBe('31');
      expect(scopeOf('m=3106200', false)).toBe('31');
    });

    it('still honours an explicit SP or MG scope on a CP2B link', () => {
      expect(scopeOf('scope=mg&m=3106200&mode=choropleth', true)).toBe('31');
      expect(scopeOf('scope=sp&tool=compare', true)).toBe('35');
    });

    it('lets an explicit Brazil scope win over leftover CP2B parameters', () => {
      expect(scopeOf('scope=br&mode=choropleth&r=sugarcane', true)).toBe(SCOPE_BRAZIL);
    });

    it('does not take a municipality outside SP and MG for a CP2B link', () => {
      expect(scopeOf('m=5102504', true)).toBe('51');
    });

    it('falls back to São Paulo for the old national link and for a place that does not exist', () => {
      expect(scopeOf('scope=brazil', true)).toBe('35');
      expect(scopeOf('scope=xx', true)).toBe('35');
      expect(scopeOf('scope=99', true)).toBe('35');
    });

    // Other states fell back to São Paulo while they had no view of their own.
    it('opens every state by its two letters or its code', () => {
      expect(scopeOf('scope=pr', true)).toBe('41');
      expect(scopeOf('scope=RJ', true)).toBe('33');
      expect(scopeOf('scope=33', true)).toBe('33');
    });

    it('opens the five regions by name, apart from the states whose letters look alike', () => {
      for (const region of ['norte', 'nordeste', 'centro-oeste', 'sudeste', 'sul']) expect(scopeOf(`scope=${region}`, true)).toBe(region);
      expect(scopeOf('scope=se', true)).toBe('28');
      expect(scopeOf('scope=pa', true)).toBe('15');
      expect(scopeOf('scope=Sul', true)).toBe('sul');
    });
  });
});

describe('isCp2bLink', () => {
  it('reads only the CP2B parameters', () => {
    expect(isCp2bLink(q('crop=soybean&level=uf&display=dots'))).toBe(false);
    expect(isCp2bLink(q('metric=biomass_tons'))).toBe(true);
  });
});

describe('scopeParamValue', () => {
  it('writes the short names', () => {
    expect(scopeParamValue(SCOPE_BRAZIL)).toBe('br');
    expect(scopeParamValue('35')).toBe('sp');
    expect(scopeParamValue('31')).toBe('mg');
    expect(scopeParamValue('41')).toBe('pr');
    expect(scopeParamValue('centro-oeste')).toBe('centro-oeste');
  });
});
