/** The phone sheet's Camadas tab: each layer with the symbol the map draws, as in the docked panel. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import MobileBottomSheet from './MobileBottomSheet';
import { symbolSvg } from '@/data/layerSymbols';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

it('shows each layer with its own symbol', () => {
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
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /^Camadas/ }));
  const picture = (svg: string) => { const box = document.createElement('div'); box.innerHTML = svg; return box.innerHTML; };
  for (const [name, id] of [['Usinas de biogás', 'biogas_plant'], ['Ferrovias', 'railways']]) {
    expect(screen.getByRole('checkbox', { name }).closest('label')?.innerHTML).toContain(picture(symbolSvg(id)));
  }
});
