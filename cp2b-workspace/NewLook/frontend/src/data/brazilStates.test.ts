import {
  BIOGAS_STATES, BRAZIL_MUNICIPALITIES, BRAZIL_REGIONS, BRAZIL_STATES, SCOPE_BRAZIL,
  hasBiogas, inScope, municipalitiesIn, placeOfScope, placeParams, regionOf, scopeView, statesOf,
} from './brazilStates';

describe('the places the map can be', () => {
  it('has the 27 states in five regions, and every municipality counted once', () => {
    expect(BRAZIL_STATES).toHaveLength(27);
    expect(BRAZIL_REGIONS.map((r) => r.id)).toEqual(['norte', 'nordeste', 'centro-oeste', 'sudeste', 'sul']);
    expect(BRAZIL_REGIONS.reduce((n, r) => n + municipalitiesIn(r.id), 0)).toBe(BRAZIL_MUNICIPALITIES);
    expect(BRAZIL_REGIONS.flatMap((r) => statesOf(r.id))).toHaveLength(27);
    expect(municipalitiesIn('41')).toBe(399);
    expect(municipalitiesIn('53')).toBe(1);
    expect(municipalitiesIn('nordeste')).toBe(1794);
    expect(municipalitiesIn(SCOPE_BRAZIL)).toBe(5571);
  });

  it('knows which states have the biogas calculated, from one list', () => {
    expect(BIOGAS_STATES).toEqual(['35', '31']);
    expect(hasBiogas('35')).toBe(true);
    expect(hasBiogas('41')).toBe(false);
    // A region is never a biogas map, even the one that holds São Paulo.
    expect(hasBiogas('sudeste')).toBe(false);
    expect(hasBiogas(SCOPE_BRAZIL)).toBe(false);
  });

  it('says which region a state is in, and which codes a place holds', () => {
    expect(regionOf('41')?.id).toBe('sul');
    expect(regionOf('sul')?.id).toBe('sul');
    expect(regionOf(SCOPE_BRAZIL)).toBeUndefined();
    expect(inScope('41', '4113700')).toBe(true);
    expect(inScope('sul', '4113700')).toBe(true);
    expect(inScope('sul', '3550308')).toBe(false);
    expect(inScope(SCOPE_BRAZIL, '3550308')).toBe(true);
  });

  it('names a place the way the API filters it', () => {
    expect(placeOfScope('41')).toBe('PR');
    expect(placeOfScope('sul')).toBe('sul');
    expect(placeOfScope(SCOPE_BRAZIL)).toBeUndefined();
    expect(placeParams('PR')).toEqual({ uf: 'PR' });
    expect(placeParams('centro-oeste')).toEqual({ region: 'centro-oeste' });
    expect(placeParams(undefined)).toEqual({});
  });

  it('frames every place', () => {
    for (const scope of [SCOPE_BRAZIL, ...BRAZIL_REGIONS.map((r) => r.id), ...BRAZIL_STATES.map((s) => s.code)]) {
      expect(Number.isFinite(scopeView(scope).zoom)).toBe(true);
    }
    expect(scopeView('sul').zoom).toBeGreaterThan(scopeView(SCOPE_BRAZIL).zoom);
  });
});
