/** The Potencial tab: the total of what the CP2B map paints, and the buttons that choose it. */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { setCvdPalette } from '@/hooks/useCvdPalette';
import { setMapPalette } from '@/hooks/useMapPalette';
import PotentialPanel from './PotentialPanel';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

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
      total={{ value: 181_000_000, counted: 645 }}
      totalMunicipalities={645}
      {...on}
      {...props}
    />,
  );
  return { ...view, ...on };
};

const group = (name: string) => within(screen.getByRole('group', { name }));

beforeEach(() => {
  setMapPalette('ylgnbu');
  setCvdPalette('viridis');
});

describe('PotentialPanel', () => {
  it('picks the metric, the origin, the scenario and the drawing from buttons', async () => {
    const { container, ...on } = setup();
    expect(group('Mostrar').getAllByRole('button').map((b) => b.textContent)).toEqual(['Biomassa', 'Biogás', 'Biometano', 'Bioenergia']);
    expect(group('Mostrar').getByRole('button', { name: 'Biomassa' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(group('Mostrar').getByRole('button', { name: 'Biometano' }));
    expect(on.onDisplayMetricChange).toHaveBeenCalledWith('biomethane_m3');
    fireEvent.click(group('Origem').getByRole('button', { name: 'Agrícola' }));
    expect(on.onBiomassTypeChange).toHaveBeenCalledWith('agricultural');
    expect(group('Cenário').getByRole('button', { name: 'Real' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(group('Cenário').getByRole('button', { name: 'Ideal' }));
    expect(on.onScenarioChange).toHaveBeenCalledWith('ideal');
    fireEvent.click(group('Desenho').getByRole('button', { name: 'Pontos' }));
    expect(on.onVisualizationModeChange).toHaveBeenCalledWith('dots');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows the methane the map falls back to for sewage, which the four buttons do not offer', () => {
    setup({ displayMetric: 'methane_m3' });
    expect(group('Mostrar').getByRole('button', { name: 'Metano' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens with the total of what is painted, in words', () => {
    setup();
    const total = screen.getByTestId('potential-total');
    expect(total).toHaveTextContent(/181\smi/);
    expect(total).toHaveTextContent('toneladas de biomassa por ano');
    expect(total).not.toHaveTextContent('com valor');
  });

  it('says what the total is of, and how many municipalities it leaves out', () => {
    setup({ displayMetric: 'biogas_m3', biomassType: 'livestock', selectedResidues: ['cattle'], total: { value: 2e9, counted: 600 } });
    const total = screen.getByTestId('potential-total');
    expect(total).toHaveTextContent('m³ de biogás por ano, Bovinos');
    expect(total).toHaveTextContent('600 de 645 municípios com valor');
  });

  it('says there is no data where the state has no value for the metric, and never a zero', () => {
    setup({ displayMetric: 'biomethane_m3', scopeUf: 'MG', place: 'Minas Gerais', total: { value: null, counted: 0 } });
    const total = screen.getByTestId('potential-total');
    expect(total).toHaveTextContent('Sem dado de Biometano em Minas Gerais');
    expect(total).not.toHaveTextContent('0');
  });

  it('gives no total of the potential while something else is painted, nor before the data came', () => {
    const { unmount } = setup({ painting: { what: 'Soja', onBack: jest.fn() } });
    expect(screen.queryByTestId('potential-total')).not.toBeInTheDocument();
    unmount();
    setup({ total: undefined });
    expect(screen.queryByTestId('potential-total')).not.toBeInTheDocument();
  });

  it('says under the scenario that biomass does not change with it, and only then', () => {
    const { unmount } = setup();
    expect(screen.getByText('Biomassa é igual nos dois cenários')).toBeInTheDocument();
    unmount();
    setup({ displayMetric: 'biogas_m3' });
    expect(screen.queryByText('Biomassa é igual nos dois cenários')).not.toBeInTheDocument();
  });

  it('keeps a sector the state has no data for in sight, off', () => {
    const { onBiomassTypeChange } = setup({ enabledCategories: ['agricultural', 'urban'], scopeUf: 'MG' });
    const off = group('Origem').getByRole('button', { name: 'Pecuária' });
    expect(off).toHaveAttribute('aria-disabled', 'true');
    expect(off).toHaveAccessibleDescription('sem dado em MG');
    fireEvent.click(off);
    expect(onBiomassTypeChange).not.toHaveBeenCalled();
  });

  it('with all origins keeps the residues behind a button, as many as the reader wants', () => {
    const { onResiduesChange, rerender } = setup();
    expect(screen.queryByRole('group', { name: 'Resíduos' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Escolher resíduos' }));
    expect(group('Resíduos').getAllByRole('button')).toHaveLength(12);
    fireEvent.click(group('Resíduos').getByRole('button', { name: 'Soja' }));
    expect(onResiduesChange).toHaveBeenCalledWith(['soybean']);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar a lista' }));
    expect(screen.queryByRole('group', { name: 'Resíduos' })).not.toBeInTheDocument();
    expect(rerender).toBeDefined();
  });

  it('names how many are chosen, and clears them', () => {
    const { onResiduesChange } = setup({ selectedResidues: ['soybean', 'cattle'] });
    fireEvent.click(screen.getByRole('button', { name: '2 resíduos escolhidos' }));
    expect(group('Resíduos').getByRole('button', { name: 'Soja' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(group('Resíduos').getByRole('button', { name: 'Milho' }));
    expect(onResiduesChange).toHaveBeenCalledWith(['soybean', 'cattle', 'corn']);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(onResiduesChange).toHaveBeenLastCalledWith([]);
  });

  it('shows the residues of the chosen origin under it, and turns off one the state has no data for', () => {
    const { onResiduesChange } = setup({
      biomassType: 'livestock',
      selectedResidues: ['cattle', 'swine', 'poultry'],
      unavailableResidues: new Set(['aquaculture', 'rpo', 'sewage']),
      scopeUf: 'MG',
    });
    expect(group('Resíduos').getAllByRole('button').map((b) => b.textContent)).toEqual(['Bovinos', 'Suínos', 'Aves', 'Aquicultura']);
    const off = group('Resíduos').getByRole('button', { name: 'Aquicultura' });
    expect(off).toHaveAccessibleDescription('sem dado em MG');
    fireEvent.click(off);
    expect(onResiduesChange).not.toHaveBeenCalled();
    fireEvent.click(group('Resíduos').getByRole('button', { name: 'Aves' }));
    expect(onResiduesChange).toHaveBeenCalledWith(['cattle', 'swine']);
  });

  it('keeps the last residue of an origin: with none the map would paint every origin', () => {
    const { onResiduesChange } = setup({ biomassType: 'livestock', selectedResidues: ['cattle'] });
    fireEvent.click(group('Resíduos').getByRole('button', { name: 'Bovinos' }));
    expect(onResiduesChange).not.toHaveBeenCalled();
  });

  it('turns off a residue without data for the metric, but lets go of one already chosen', () => {
    const { onResiduesChange } = setup({ selectedResidues: ['sewage', 'soybean'], residuesWithoutMetric: new Set(['sewage', 'rpo']) });
    fireEvent.click(screen.getByRole('button', { name: '2 resíduos escolhidos' }));
    const off = group('Resíduos').getByRole('button', { name: 'Poda urbana' });
    expect(off).toHaveAccessibleDescription('sem dado de Biomassa');
    fireEvent.click(off);
    expect(onResiduesChange).not.toHaveBeenCalled();
    fireEvent.click(group('Resíduos').getByRole('button', { name: 'Lodo de ETE' }));
    expect(onResiduesChange).toHaveBeenCalledWith(['soybean']);
  });

  it('has the eight scales as swatches, with the chosen name beside the title', () => {
    setup();
    const scales = group('Escala de cores');
    expect(scales.getAllByRole('button')).toHaveLength(8);
    fireEvent.click(scales.getByRole('button', { name: 'Verdes' }));
    expect(scales.getByRole('button', { name: 'Verdes' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Verdes')).toBeInTheDocument();
  });

  it('draws the default scale as the metric paints it', () => {
    setup({ displayMetric: 'biogas_m3' });
    expect(group('Escala de cores').getByRole('button', { name: 'Biogás (padrão)' })).toHaveAttribute('aria-pressed', 'true');
    expect(group('Escala de cores').queryByRole('button', { name: /Verde-Azul/ })).not.toBeInTheDocument();
  });

  it('shows only the safe scales in colour-blind mode, and the reader’s own when it is off again', () => {
    setMapPalette('greens');
    const onToggleDaltonic = jest.fn();
    const { unmount } = setup({ daltonic: true, onToggleDaltonic });
    expect(group('Escala de cores').getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Viridis', 'Cividis', 'Azul (mono)']);
    fireEvent.click(group('Escala de cores').getByRole('button', { name: 'Cividis' }));
    expect(group('Escala de cores').getByRole('button', { name: 'Cividis' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('switch', { name: 'Modo daltônico' }));
    expect(onToggleDaltonic).toHaveBeenCalled();
    unmount();
    setup({ onToggleDaltonic });
    expect(group('Escala de cores').getByRole('button', { name: 'Verdes' })).toHaveAttribute('aria-pressed', 'true');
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
    expect(screen.getAllByRole('group')).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Escala de cores' })).toBeInTheDocument();
    expect(screen.queryByTestId('potential-total')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver São Paulo' }));
    expect(onJump).toHaveBeenCalled();
  });
});
