/** The Potencial tab: what the CP2B map paints, in five thin rows. */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import PotentialPanel from './PotentialPanel';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/hooks/useGeospatialData', () => ({ useSummaryStatistics: () => ({ data: undefined }) }));

const setup = (props: Partial<React.ComponentProps<typeof PotentialPanel>> = {}) => {
  const on = {
    onDisplayMetricChange: jest.fn(), onBiomassTypeChange: jest.fn(), onResiduesChange: jest.fn(),
    onScenarioChange: jest.fn(), onVisualizationModeChange: jest.fn(),
  };
  const view = render(
    <PotentialPanel
      displayMetric="biomass_tons"
      biomassType="total"
      selectedResidues={[]}
      scenario="real"
      visualizationMode="choropleth"
      enabledCategories={['agricultural', 'livestock', 'urban']}
      scopeUf="SP"
      municipalityCount={645}
      totalMunicipalities={645}
      {...on}
      {...props}
    />,
  );
  return { ...view, ...on };
};

describe('PotentialPanel', () => {
  it('picks the metric and the sector from a list, the scenario and the drawing from plain text', async () => {
    const { container, ...on } = setup();
    fireEvent.change(screen.getByRole('combobox', { name: 'Mostrar' }), { target: { value: 'biomethane_m3' } });
    expect(on.onDisplayMetricChange).toHaveBeenCalledWith('biomethane_m3');
    fireEvent.change(screen.getByRole('combobox', { name: 'Origem' }), { target: { value: 'agricultural' } });
    expect(on.onBiomassTypeChange).toHaveBeenCalledWith('agricultural');
    const scenario = within(screen.getByRole('group', { name: 'Cenário' }));
    expect(scenario.getByRole('button', { name: 'Real' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(scenario.getByRole('button', { name: 'Ideal' }));
    expect(on.onScenarioChange).toHaveBeenCalledWith('ideal');
    fireEvent.click(within(screen.getByRole('group', { name: 'Desenho' })).getByRole('button', { name: 'Pontos' }));
    expect(on.onVisualizationModeChange).toHaveBeenCalledWith('dots');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('keeps a sector the state has no data for in the list, off', () => {
    setup({ enabledCategories: ['agricultural', 'urban'], scopeUf: 'MG' });
    expect(screen.getByRole('option', { name: /Pecuária/ })).toBeDisabled();
  });

  it('counts only the residues picked in its note, as many as the reader wants', () => {
    const { onResiduesChange } = setup({ selectedResidues: ['soybean'] });
    const open = screen.getByRole('button', { name: 'Resíduo: Soja' });
    fireEvent.click(open);
    const note = within(screen.getByRole('dialog', { name: 'Resíduo' }));
    expect(note.getByRole('checkbox', { name: 'Soja' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(note.getByRole('checkbox', { name: 'Milho' }));
    expect(onResiduesChange).toHaveBeenCalledWith(['soybean', 'corn']);
    fireEvent.click(note.getByRole('button', { name: 'Limpar filtros' }));
    expect(onResiduesChange).toHaveBeenLastCalledWith([]);
  });

  it('reads "Todos" for a whole sector, and turns off a residue the state has no data for', () => {
    setup({
      biomassType: 'livestock',
      selectedResidues: ['cattle', 'swine', 'poultry'],
      unavailableResidues: new Set(['aquaculture', 'rpo', 'sewage']),
      scopeUf: 'MG',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Resíduo: Todos' }));
    expect(screen.getByRole('checkbox', { name: 'Aquicultura' })).toBeDisabled();
  });

  it('says when something else paints the map, with the way back', () => {
    const onBack = jest.fn();
    setup({ painting: { what: 'Soja · Área · 2024', onBack } });
    expect(screen.getByText(/O mapa mostra agora: Soja · Área · 2024/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao potencial' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('in Brasil is one sentence and the way to São Paulo', () => {
    const onJump = jest.fn();
    setup({ onJump });
    expect(screen.getByText(/calculado para São Paulo e Minas Gerais/)).toBeInTheDocument();
    // Only the colours, which the Monitor's map uses too.
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.getByRole('combobox', { name: 'Escala' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver São Paulo' }));
    expect(onJump).toHaveBeenCalled();
  });
});
