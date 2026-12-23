import { FEEDSTOCK_VARIABLES, PLANTED_FOREST, feedstockGroup, feedstockSource, feedstockUnit, isFeedstock } from './feedstock';

describe('feedstock catalogue', () => {
  it('is the route\'s whitelist (herd totals, aquaculture and SNIS, no subsets or products) and planted forest', () => {
    expect(FEEDSTOCK_VARIABLES).toHaveLength(15);
    expect(FEEDSTOCK_VARIABLES.filter((v) => v !== PLANTED_FOREST)).toHaveLength(14);
    expect(isFeedstock('bovino')).toBe(true);
    expect(isFeedstock('suino_matrizes')).toBe(false);
    expect(isFeedstock('leite')).toBe(false);
    expect(isFeedstock('sugarcane')).toBe(false);
    expect(isFeedstock(null)).toBe(false);
  });

  it('names each variable\'s group, publisher and served unit', () => {
    expect(feedstockGroup('codornas')).toBe('herds');
    expect(feedstockSource('aquicultura_camarao')).toBe('ppm');
    expect(feedstockSource('esgoto_tratado')).toBe('snis');
    expect(feedstockUnit('galinaceos_total')).toBe('head');
    expect(feedstockUnit('aquicultura_peixes')).toBe('kg');
    expect(feedstockUnit('esgoto_coletado')).toBe('mil_m3');
    expect(feedstockUnit('rdo_rpu_coletado')).toBe('t');
    expect([feedstockGroup(PLANTED_FOREST), feedstockSource(PLANTED_FOREST), feedstockUnit(PLANTED_FOREST)]).toEqual(['forest', 'mapbiomas', 'ha']);
  });
});
