/** The phone sheet's Camadas tab: each layer with the symbol the map draws, as in the docked panel. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import MobileBottomSheet from './MobileBottomSheet';
import { symbolSvg } from '@/data/layerSymbols';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
let mockMissing = new Set<string>();
jest.mock('@/hooks/useLayerCounts', () => ({ useLayerCounts: () => ({ counts: {}, missing: mockMissing }) }));

const view = (props: Partial<React.ComponentProps<typeof MobileBottomSheet>> = {}) => (
    <MobileBottomSheet
      selectedResidues={[]} onResiduesChange={jest.fn()}
      biomassType="total" onBiomassTypeChange={jest.fn()}
      visualizationMode="choropleth" onVisualizationModeChange={jest.fn()}
      opacity={0.55} onOpacityChange={jest.fn()}
      layers={[{ id: 'biogas_plant', name: 'Usinas de biogás', visible: true }, { id: 'railways', name: 'Ferrovias', visible: false }]}
      onLayerToggle={jest.fn()}
      municipalityCount={645} totalMunicipalities={645}
      colorMode="biogas" onColorModeChange={jest.fn()}
      scenario="real" onScenarioChange={jest.fn()}
      daltonic={false} onToggleDaltonic={jest.fn()}
      {...props}
    />
);
const sheet = (props: Partial<React.ComponentProps<typeof MobileBottomSheet>> = {}) => render(view(props));

it('shows each layer with its own symbol', () => {
  sheet();
  fireEvent.click(screen.getByRole('button', { name: /^Camadas/ }));
  const picture = (svg: string) => { const box = document.createElement('div'); box.innerHTML = svg; return box.innerHTML; };
  for (const [name, id] of [['Usinas de biogás', 'biogas_plant'], ['Ferrovias', 'railways']]) {
    expect(screen.getByRole('checkbox', { name }).closest('label')?.innerHTML).toContain(picture(symbolSvg(id)));
  }
});

it('beyond SP and MG leaves out a layer with nothing loaded', () => {
  mockMissing = new Set(['railways']);
  sheet({ filters: <p>filtros</p> });
  fireEvent.click(screen.getByRole('button', { name: /^Camadas/ }));
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(screen.getByRole('checkbox', { name: 'Usinas de biogás' })).toBeInTheDocument();
});

it('tells which tab is open, closes with Escape and gives the focus back', () => {
  sheet();
  const tab = screen.getByRole('button', { name: /^Camadas/ });
  expect(tab).toHaveAttribute('type', 'button');
  expect(tab).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(tab);
  expect(tab).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('button', { name: 'Mapa' })).toHaveAttribute('aria-expanded', 'false');
  const content = document.getElementById(tab.getAttribute('aria-controls') as string);
  const slider = screen.getByRole('slider', { name: 'Opacidade do mapa' });
  expect(content).toContainElement(slider);
  expect(slider).toHaveAttribute('aria-valuetext', '55%');
  slider.focus();
  fireEvent.keyDown(slider, { key: 'Escape' });
  expect(tab).toHaveAttribute('aria-expanded', 'false');
  expect(tab).toHaveFocus();
});

it('gets out of the way of the card when the reader picks a place, the same one too', () => {
  const { rerender } = render(view({ picks: 1 }));
  const tab = screen.getByRole('button', { name: /^Camadas/ });
  fireEvent.click(tab);
  rerender(view({ picks: 1 }));
  expect(tab).toHaveAttribute('aria-expanded', 'true');
  rerender(view({ picks: 2 }));
  expect(tab).toHaveAttribute('aria-expanded', 'false');
});

it('leaves the ranking when a place is picked on the map over it', () => {
  const onLeaveMunicipalities = jest.fn();
  const ranking = { municipalities: () => <p>ranking</p>, municipalitiesOn: true, onLeaveMunicipalities, initialSheet: 'municipalities' as const };
  const { rerender } = render(view({ ...ranking, picks: 0 }));
  expect(screen.getByText('ranking')).toBeInTheDocument();
  expect(onLeaveMunicipalities).not.toHaveBeenCalled();
  rerender(view({ ...ranking, picks: 1 }));
  expect(screen.queryByText('ranking')).not.toBeInTheDocument();
  expect(onLeaveMunicipalities).toHaveBeenCalledTimes(1);
});
