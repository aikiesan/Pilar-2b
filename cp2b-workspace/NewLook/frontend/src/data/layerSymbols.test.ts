/** One set of symbols for the layer list, the map and the legend. */
import { LAYER_SYMBOLS, layerLineStyle, symbolSvg } from './layerSymbols';

describe('layerSymbols', () => {
  it('draws plants as round pins and gas points as rounded squares, each with its own colour', () => {
    const plants = ['biogas_plant', 'ethanol_plant', 'biomass_thermal_plant', 'biodiesel_plant', 'slaughterhouse'];
    const gas = ['gas_delivery_point', 'compression_station', 'gas_processing_unit'];
    for (const id of plants) expect(symbolSvg(id)).toContain('<circle cx="16"');
    for (const id of gas) expect(symbolSvg(id)).toContain('<rect x="1.5"');
    const colours = [...plants, ...gas].map((id) => LAYER_SYMBOLS[id].color);
    expect(new Set(colours).size).toBe(colours.length);
  });

  it('draws a white icon in every point symbol, dark on the yellow substation, and no emoji', () => {
    for (const [id, s] of Object.entries(LAYER_SYMBOLS)) {
      const svg = symbolSvg(id);
      expect(svg).not.toMatch(/\p{Extended_Pictographic}/u);
      if (s.kind === 'pin' || s.kind === 'square') {
        expect(svg).toContain(`stroke="${id === 'substation' ? '#1E3E4C' : '#fff'}" stroke-width="2.3"`);
      }
    }
  });

  it('gives a line on the map the colour and dashes of its swatch', () => {
    expect(layerLineStyle('gas_pipeline_transport')).toEqual({ color: '#D9480F' });
    expect(layerLineStyle('gas_pipeline_distribution')).toEqual({ color: '#D9480F', dashArray: '4 2.5' });
    expect(symbolSvg('gas_pipeline_distribution')).toContain('stroke-dasharray="4 2.5"');
  });

  it('has nothing to draw for a layer without a symbol', () => {
    expect(symbolSvg('nope')).toBe('');
  });
});
