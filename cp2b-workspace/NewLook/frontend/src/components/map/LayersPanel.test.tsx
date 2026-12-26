/** The Camadas tab: basemap, four groups of layers, a note for each one. */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import LayersPanel, { LAYER_GROUPS } from './LayersPanel';
import { sourceCatalog } from '@/test/fixtures/sourceCatalog';
import ptBR from '../../../messages/pt-BR.json';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/hooks/useDataSources', () => ({ ...jest.requireActual('@/hooks/useDataSources'), useDataSources: () => mockCatalog }));
const mockUseLayerCounts = jest.fn();
jest.mock('@/hooks/useLayerCounts', () => ({ useLayerCounts: (...args: unknown[]) => mockUseLayerCounts(...args) }));
const mockCatalog = sourceCatalog;

const names = ptBR.Map.layerNames as Record<string, string>;
const layers = Object.keys(names).map((id) => ({ id, name: names[id], visible: id === 'municipalities' || id === 'biogas_plant' }));

const setup = (props: Partial<React.ComponentProps<typeof LayersPanel>> = {}) => {
  const on = { onLayerToggle: jest.fn(), onBasemapChange: jest.fn(), onOpacityChange: jest.fn() };
  const view = render(
    <LayersPanel layers={layers} scope="SP" basemap="mapa" opacity={0.7} {...on} {...props} />,
  );
  return { ...view, ...on };
};

beforeEach(() => mockUseLayerCounts.mockReturnValue({ counts: { biogas_plant: 51, ethanol_plant: 161 }, missing: new Set(['settlement']) }));

describe('LayersPanel', () => {
  it('has a place in one of the four groups for every layer the map can show', () => {
    expect(LAYER_GROUPS.flatMap((g) => [...g.ids]).sort()).toEqual(Object.keys(names).sort());
    expect(LAYER_GROUPS).toHaveLength(4);
  });

  it('picks the basemap from three pictures', () => {
    const { onBasemapChange } = setup();
    const maps = within(screen.getByRole('radiogroup', { name: 'Fundo do mapa' }));
    expect(maps.getAllByRole('radio')).toHaveLength(3);
    expect(maps.getByRole('radio', { name: 'Terreno' })).not.toBeChecked();
    expect(maps.getByRole('radio', { name: 'Ruas' })).toBeChecked();
    fireEvent.click(maps.getByRole('radio', { name: 'Satélite' }));
    expect(onBasemapChange).toHaveBeenCalledWith('satelite');
  });

  it('opens one group at a time, under the four rows, and closes it', () => {
    setup();
    const group = (name: RegExp) => screen.getByRole('button', { name });
    expect(group(/^Usinas/)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('switch', { name: 'Usinas de biogás' })).toBeChecked();
    fireEvent.click(group(/^Território/));
    expect(group(/^Usinas/)).toHaveAttribute('aria-expanded', 'false');
    expect(group(/^Território/)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('switch', { name: 'Usinas de biogás' })).not.toBeInTheDocument();
    fireEvent.click(group(/^Território/));
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('says on a group how many of its layers are on, or how many it has', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /^Território/ }));
    // Closed, and one of its layers still on the map.
    expect(screen.getByRole('button', { name: /^Usinas/ })).toHaveTextContent('1 ligada');
    expect(screen.getByRole('button', { name: /^Rede de gás/ })).toHaveTextContent('6');
  });

  it('shows each layer with its symbol, its count for the scope, and turns it on', async () => {
    const { container, onLayerToggle } = setup();
    const row = screen.getByRole('switch', { name: 'Usinas de etanol' });
    expect(row).toHaveAccessibleDescription('161');
    expect(row.querySelector('svg')).not.toBeNull();
    fireEvent.click(row);
    expect(onLayerToggle).toHaveBeenCalledWith('ethanol_plant', true);
    expect(mockUseLayerCounts).toHaveBeenLastCalledWith('SP', expect.arrayContaining(['ethanol_plant', 'slaughterhouse']), true);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says what a layer is and cites the registry, in a small note', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Sobre: Usinas de biogás' }));
    const note = screen.getByRole('dialog', { name: 'Usinas de biogás' });
    expect(note).toHaveTextContent('Usinas que produzem biogás');
    expect(note).toHaveTextContent(sourceCatalog.sources[sourceCatalog.layers.biogas_plant[0]].title);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('turns off a layer that has no data loaded, and says so', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /^Território/ }));
    const row = screen.getByRole('switch', { name: 'Assentamentos' });
    expect(row).toBeDisabled();
    expect(row).toHaveAccessibleDescription('sem dado');
  });

  it('in Brasil keeps the state layers in sight, off, with the reason', () => {
    setup({
      scope: 'BR',
      layers: layers.map((l) => (l.id === 'etes' || l.id === 'municipalities' ? { ...l, visible: false, disabledReason: 'Só em São Paulo.' } : l)),
    });
    fireEvent.click(screen.getByRole('button', { name: /^Energia/ }));
    expect(screen.getByRole('switch', { name: 'Tratamento de esgoto' })).toHaveAccessibleDescription('só SP');
    fireEvent.click(screen.getByRole('button', { name: /^Território/ }));
    expect(screen.getByRole('switch', { name: 'Municípios' })).toHaveAccessibleDescription('SP e MG');
  });

  it('sets how strong the colours are', () => {
    const { onOpacityChange } = setup();
    fireEvent.change(screen.getByRole('slider', { name: /Opacidade/ }), { target: { value: '0.5' } });
    expect(onOpacityChange).toHaveBeenCalledWith(0.5);
  });
});
