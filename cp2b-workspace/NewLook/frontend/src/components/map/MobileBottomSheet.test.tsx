/** The phone sheet's Camadas tab: each layer with the symbol the map draws, as in the docked panel. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import MobileBottomSheet from './MobileBottomSheet';
import { symbolSvg } from '@/data/layerSymbols';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
let mockMissing = new Set<string>();
jest.mock('@/hooks/useLayerCounts', () => ({ useLayerCounts: () => ({ counts: {}, missing: mockMissing }) }));

const sheet = (props: Partial<React.ComponentProps<typeof MobileBottomSheet>> = {}) =>
  render(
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
    />,
  );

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
