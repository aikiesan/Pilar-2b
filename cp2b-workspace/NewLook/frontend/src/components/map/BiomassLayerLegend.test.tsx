/** The key to the symbols on the map: exactly the layers that are on. */
import { render, screen, within } from '@testing-library/react';
import BiomassLayerLegend from './BiomassLayerLegend';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

describe('BiomassLayerLegend', () => {
  it('renders nothing when no layer with a symbol is on', () => {
    const { container } = render(<BiomassLayerLegend layerIds={['municipalities', 'mapbiomas', 'intermediate-regions']} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names only the layers that are on, each beside its symbol', () => {
    render(<BiomassLayerLegend layerIds={['biogas_plant', 'gas_delivery_point']} />);
    const rows = within(screen.getByRole('list', { name: 'No mapa' })).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual(['Usinas de biogás', 'Pontos de entrega']);
    for (const r of rows) expect(r.querySelector('svg')).not.toBeNull();
  });

  it('covers every plant type, Biodiesel included', () => {
    render(<BiomassLayerLegend layerIds={['biogas_plant', 'ethanol_plant', 'biomass_thermal_plant', 'biodiesel_plant']} />);
    for (const name of ['Usinas de biogás', 'Usinas de etanol', 'Térmicas a biomassa', 'Usinas de biodiesel']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });
});
