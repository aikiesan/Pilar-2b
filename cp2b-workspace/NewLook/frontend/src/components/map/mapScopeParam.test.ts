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
  });

  describe('with the Brazil scope switched on', () => {
    // São Paulo is the project's main view (Lucas, 2026-12-10): a bare /map opens it even
    // with Brazil on. Brazil is one click away in the scope menu, or ?scope=br.
    it('opens São Paulo when the link names no scope', () => {
      expect(scopeOf('', true)).toBe('35');
      // The Biomass Monitor bar writes crop, qty and year in SP too.
      expect(scopeOf('crop=soybean&qty=area&year=2024', true)).toBe('35');
    });

    it('opens Brazil for a link to a unit outside SP and MG, which only Brazil can show', () => {
      expect(scopeOf('crop=soybean&qty=area&source=pam&year=2024&area=5102504', true)).toBe(SCOPE_BRAZIL);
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
      expect(scopeOf('m=5102504', true)).toBe(SCOPE_BRAZIL);
    });

    it('falls back to São Paulo for the old national link and other states', () => {
      expect(scopeOf('scope=brazil', true)).toBe('35');
      expect(scopeOf('scope=rj', true)).toBe('35');
      expect(scopeOf('scope=33', true)).toBe('35');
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
  });
});
