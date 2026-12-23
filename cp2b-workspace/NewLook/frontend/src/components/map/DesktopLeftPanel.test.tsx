/**
 * The left panel's controls have names: each layer switch and the opacity slider. Icons are decorative (the lucide mock hides them, as the
 * real icons are), so an icon-only button needs a name of its own.
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import DesktopLeftPanel from './DesktopLeftPanel';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/navigation', () => ({
  Link: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
jest.mock('@/hooks/useGeospatialData', () => ({ useSummaryStatistics: () => ({ data: undefined }) }));
jest.mock('@/hooks/useDataSources', () => ({
  ...jest.requireActual('@/hooks/useDataSources'),
  useDataSources: () => jest.requireActual('@/test/fixtures/sourceCatalog').sourceCatalog,
}));

const baseProps: React.ComponentProps<typeof DesktopLeftPanel> = {
  selectedResidues: [],
  onResiduesChange: () => {},
  biomassType: 'total',
  onBiomassTypeChange: () => {},
  visualizationMode: 'choropleth',
  onVisualizationModeChange: () => {},
  opacity: 0.8,
  onOpacityChange: () => {},
  layers: [{ id: 'municipalities', name: 'Municípios', visible: true }],
  onLayerToggle: () => {},
  municipalityCount: 645,
  totalMunicipalities: 645,
  onOpenExport: () => {},
  colorMode: 'biogas',
  onColorModeChange: () => {},
};

describe('DesktopLeftPanel', () => {
  it('offers the four analyses and turns the chosen one off on a second click', () => {
    const onAnalysisChange = jest.fn();
    const { rerender } = render(<DesktopLeftPanel {...baseProps} onAnalysisChange={onAnalysisChange} />);
    const gap = screen.getByRole('button', { name: /Potencial sem planta/ });
    expect(screen.getAllByRole('button', { name: /metano × usinas|metano × gasoduto|agrícola × pecuária|Ideal × perda/ })).toHaveLength(4);
    fireEvent.click(gap);
    expect(onAnalysisChange).toHaveBeenLastCalledWith('lacuna');

    rerender(<DesktopLeftPanel {...baseProps} onAnalysisChange={onAnalysisChange} activeAnalysis="lacuna" />);
    expect(screen.getByRole('button', { name: /Potencial sem planta/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Potencial sem planta/ }));
    expect(onAnalysisChange).toHaveBeenLastCalledWith(null);
  });

  it('offers the four sectors in "O mapa mostra", off where the state has no data', () => {
    const onBiomassTypeChange = jest.fn();
    render(
      <DesktopLeftPanel
        {...baseProps}
        onBiomassTypeChange={onBiomassTypeChange}
        availableResidueCategories={['agricultural', 'urban']}
      />,
    );
    const sectors = screen.getByRole('group', { name: 'Tipo de Biomassa' });
    expect(within(sectors).getByRole('button', { name: 'Total' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(sectors).getByRole('button', { name: 'Agrícola' }));
    expect(onBiomassTypeChange).toHaveBeenCalledWith('agricultural');
    expect(within(sectors).getByRole('button', { name: 'Pecuária' })).toBeDisabled();
  });

  it('holds the scenario and the colorblind mode, which used to float over the map', () => {
    const onScenarioChange = jest.fn();
    const onToggleDaltonic = jest.fn();
    render(
      <DesktopLeftPanel {...baseProps} scenario="real" onScenarioChange={onScenarioChange} daltonic onToggleDaltonic={onToggleDaltonic} />,
    );
    const scenarios = screen.getByRole('group', { name: 'Cenário' });
    expect(within(scenarios).getByRole('button', { name: 'Real' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(scenarios).getByRole('button', { name: 'Ideal' }));
    expect(onScenarioChange).toHaveBeenCalledWith('ideal');
    const colorblind = screen.getByRole('switch', { name: 'Modo daltônico' });
    expect(colorblind).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(colorblind);
    expect(onToggleDaltonic).toHaveBeenCalled();
  });

  it('folds to its edge strip under the map’s control, keeping one button per section', () => {
    const onCollapsedChange = jest.fn();
    const { rerender } = render(<DesktopLeftPanel {...baseProps} collapsed={false} onCollapsedChange={onCollapsedChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Recolher painel' }));
    expect(onCollapsedChange).toHaveBeenLastCalledWith(true);

    rerender(<DesktopLeftPanel {...baseProps} collapsed onCollapsedChange={onCollapsedChange} />);
    expect(screen.queryByRole('link', { name: 'Fontes' })).not.toBeInTheDocument();
    const sections = screen.getByRole('navigation', { name: 'Seções do painel' });
    expect(sections.querySelectorAll('button')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Expandir painel' }));
    expect(onCollapsedChange).toHaveBeenLastCalledWith(false);
  });

  it('keeps sources and tools out of the panel body, in its footer', () => {
    render(<DesktopLeftPanel {...baseProps} />);
    expect(screen.queryByRole('button', { name: 'Ferramentas' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fontes' })).toHaveAttribute('href', expect.stringContaining('/data'));
    expect(screen.getByRole('button', { name: 'Copiar link' })).toBeInTheDocument();
    // Until Compare on the map exists, Compare opens the comparison page.
    expect(screen.getByRole('link', { name: 'Comparar' })).toHaveAttribute('href', expect.stringContaining('/compare'));
  });

  it('folds a layer group away and back', () => {
    render(<DesktopLeftPanel {...baseProps} />);
    const group = screen.getByRole('button', { name: /Base/ });
    expect(group).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(group);
    expect(screen.queryByRole('switch', { name: 'Municípios' })).not.toBeInTheDocument();
    fireEvent.click(group);
    expect(screen.getByRole('switch', { name: 'Municípios' })).toBeInTheDocument();
  });

  it('names each layer switch after its layer', async () => {
    const onLayerToggle = jest.fn();
    const { container } = render(<DesktopLeftPanel {...baseProps} onLayerToggle={onLayerToggle} />);
    const toggle = screen.getByRole('switch', { name: 'Municípios' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(toggle);
    expect(onLayerToggle).toHaveBeenCalledWith('municipalities', false);
    expect(screen.getByRole('slider', { name: 'Opacidade do Mapa: 80%' })).toHaveValue('0.8');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('cites the sources of a layer that is on the map, and only then', async () => {
    const layers = [
      { id: 'municipalities', name: 'Municípios', visible: true, icon: '🗺️' },
      { id: 'biogas_plant', name: 'Usinas de biogás', visible: false, icon: '⚡' },
    ];
    const { container } = render(<DesktopLeftPanel {...baseProps} layers={layers} />);
    const link = screen.getByRole('link', { name: /\(Fonte \(Oficial\): IBGE, Malha Municipal 2025 — IBGE, 2025\./ });
    expect(link).toHaveAttribute('href', expect.stringContaining('15774-malhas'));
    expect(link).toHaveTextContent('IBGE, malha 2025');
    // The platform's own estimate has no link, and says it is an estimate.
    expect(screen.getByText(/^Fonte \(Estimativa\): Método CP2b v5\.1/)).toBeInTheDocument();
    expect(screen.queryByText('MapBiomas 10.1')).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  describe('Brasil', () => {
    const brazilLayers = [
      { id: 'municipalities', name: 'Municípios SP + MG', visible: false, icon: '📍', disabledReason: 'O mapa base do CP2B (SP e MG).' },
      { id: 'biogas_plant', name: 'Usinas de biogás', visible: true, icon: '🏭' },
      { id: 'gas_delivery_point', name: 'Pontos de entrega', visible: false, icon: '🔷', disabledReason: 'Carregada só para São Paulo.' },
    ];
    const brazil = { title: 'Biomassa · Brasil', notice: <p>Dados sintéticos</p>, controls: <button>Município</button> };

    it('is the same window, titled for Brasil, with the layers first, then the level', async () => {
      const { container } = render(
        <DesktopLeftPanel {...baseProps} layers={brazilLayers} brazil={brazil} onAnalysisChange={() => {}} />,
      );
      const panel = screen.getByRole('complementary', { name: 'Biomassa · Brasil' });
      expect(within(panel).getByText('Biomassa · Brasil')).toBeInTheDocument();
      expect(within(panel).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Camadas', 'O mapa mostra']);
      expect(within(panel).getByText('Dados sintéticos').compareDocumentPosition(within(panel).getByRole('heading', { name: 'Camadas' })))
        .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(within(panel).getByRole('button', { name: 'Município' })).toBeInTheDocument();
      // The footer keeps what works for the country.
      expect(within(panel).getByRole('button', { name: 'Copiar link' })).toBeInTheDocument();
      expect(within(panel).getByRole('link', { name: /Fontes/ })).toBeInTheDocument();
      // No CP2B strip, analyses, sector row, compare or export.
      expect(within(panel).queryByRole('group', { name: /Tipo de biomassa/i })).not.toBeInTheDocument();
      expect(within(panel).queryByText('645/645')).not.toBeInTheDocument();
      expect(within(panel).queryByRole('link', { name: /Comparar/ })).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it('locks the layers Brasil cannot draw, with the reason under each, and keeps the rest', () => {
      const onLayerToggle = jest.fn();
      render(<DesktopLeftPanel {...baseProps} layers={brazilLayers} brazil={brazil} onLayerToggle={onLayerToggle} />);
      fireEvent.click(screen.getByRole('button', { name: /Rota do biometano/ }));
      const gas = screen.getByRole('switch', { name: 'Pontos de entrega' });
      expect(gas).toBeDisabled();
      expect(gas).toHaveAccessibleDescription('Carregada só para São Paulo.');
      // A group with nothing to switch on goes below the others and starts closed.
      const groups = screen.getAllByRole('button', { expanded: false }).concat(screen.getAllByRole('button', { expanded: true }));
      const base = groups.find((b) => /^Base/.test(b.textContent ?? '')) as HTMLElement;
      const infra = groups.find((b) => /^Infraestrutura/.test(b.textContent ?? '')) as HTMLElement;
      expect(base).toHaveAttribute('aria-expanded', 'false');
      expect(infra.compareDocumentPosition(base)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      fireEvent.click(base);
      expect(screen.getByRole('switch', { name: 'Municípios SP + MG' })).toBeDisabled();
      const plants = screen.getByRole('switch', { name: 'Usinas de biogás' });
      expect(plants).toBeEnabled();
      fireEvent.click(plants);
      expect(onLayerToggle).toHaveBeenCalledWith('biogas_plant', false);
    });

    it('folds to the strip without the analyses icon', () => {
      render(<DesktopLeftPanel {...baseProps} layers={brazilLayers} brazil={brazil} collapsed />);
      expect(screen.queryByRole('button', { name: /Análises/ })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'O mapa mostra' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Camadas' })).toBeInTheDocument();
    });
  });
});
