/** The docked panel composes the seven tabs; each tab's own behaviour is in its own test. */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { axe } from 'jest-axe';
import DesktopLeftPanel, { type DesktopLeftPanelProps } from './DesktopLeftPanel';
import { DOCK_WIDTH_CLASS } from './MapDock';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/navigation', () => ({ Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
let mockExport = false;
jest.mock('@/lib/featureFlags', () => ({ ...jest.requireActual('@/lib/featureFlags'), get DATA_EXPORT_ENABLED() { return mockExport; } }));

const noop = () => undefined;
const props: DesktopLeftPanelProps = {
  place: 'São Paulo',
  tab: 'potential',
  onTabChange: noop,
  folded: false,
  onFoldedChange: noop,
  potential: {
    total: { value: 181e6, counted: 645 },
    displayMetric: 'biomass_tons', onDisplayMetricChange: noop, biomassType: 'total', onBiomassTypeChange: noop,
    selectedResidues: [], onResiduesChange: noop, scenario: 'real', onScenarioChange: noop,
    visualizationMode: 'choropleth', onVisualizationModeChange: noop,
    enabledCategories: ['agricultural', 'livestock', 'urban'], scopeUf: 'SP', totalMunicipalities: 645,
  },
  monitor: {
    uf: 'SP', place: 'São Paulo', crops: [{ code: 'sugarcane', has_residue: true }],
    pick: { crop: null, qty: 'area', year: null, satellite: false }, years: [], preliminaryYears: [], hasSatellite: false,
    onChange: noop, feed: { pick: { variable: null, year: null }, years: [], off: {}, onChange: noop },
  },
  scenarioLabel: 'Real',
  ranking: {
    rows: [{ code: '3509502', name: 'Campinas', value: 9_000_000, position: 1 }], measure: 'total', onMeasure: noop,
    picked: null, onPick: noop, place: 'São Paulo', onJump: noop,
  },
  project: {
    access: 'allowed', place: null, radius: 50, onRadius: noop, onTruck: noop, onJump: noop,
    amounts: null, sources: ['agricultural', 'livestock', 'urban'], onSources: noop, take: 100, onTake: noop,
  },
  layers: {
    layers: [{ id: 'biogas_plant', name: 'Biogás', visible: true }, { id: 'slaughterhouse', name: 'Frigoríficos', visible: false }],
    onLayerToggle: noop, scope: 'SP', basemap: 'mapa', onBasemapChange: noop, opacity: 0.7, onOpacityChange: noop,
  },
  analyses: {
    uf: 'SP', tools: ['land', 'cross'], activeTool: null, onTool: noop, activeQuestion: null, onQuestion: noop,
    registry: [], colorMode: 'biogas', onColorMode: noop,
  },
  sources: { layerIds: ['municipalities'], visibleLayerIds: [], potentialOn: true, monitorOn: null, truckOn: false },
  guide: <button type="button">Guia</button>,
};
const draw = (patch: Partial<DesktopLeftPanelProps> = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DesktopLeftPanel {...props} {...patch} />
    </QueryClientProvider>,
  );
const tabs = () => within(screen.getByRole('tablist')).getAllByRole('tab').map((el) => el.textContent);
const asked = () => (global.fetch as jest.Mock).mock.calls.map(([url]) => String(url));

beforeEach(() => {
  mockExport = false;
  global.fetch = jest.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })) as unknown as typeof fetch;
});

describe('DesktopLeftPanel', () => {
  it('has one tab per section, in order, and the guide at the foot', () => {
    draw();
    expect(tabs()).toEqual(['Potencial', 'Monitor', 'Municípios', 'Projeto', 'Camadas', 'Análises', 'Fontes']);
    expect(screen.getByRole('button', { name: 'Guia' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: /São Paulo/ })).toBeInTheDocument();
  });

  it.each([
    ['potential', 'Potencial', 'Quanto cada município pode dar'],
    ['monitor', 'Biomass Monitor', 'O que cada lugar produz, ano a ano'],
    ['municipalities', 'Municípios', 'Do maior para o menor, em biometano'],
    ['project', 'Projeto', 'Monte uma usina em quatro passos'],
    ['layers', 'Camadas', 'O que aparece em cima do mapa'],
    ['analyses', 'Análises', 'Escolha uma ferramenta e use no mapa'],
    ['sources', 'Fontes', 'De onde vem cada dado do mapa'],
  ] as const)('heads the tab %s with its name and one plain sentence, in every place', async (tab, title, line) => {
    const abroad = draw({ tab, place: 'Brasil', national: true });
    expect(within(screen.getByRole('tabpanel')).getByText(line)).toBeInTheDocument();
    abroad.unmount();
    const { container } = draw({ tab });
    const panel = within(screen.getByRole('tabpanel'));
    expect(panel.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    expect(panel.getByText(line)).toBeInTheDocument();
    await act(async () => { expect(await axe(container)).toHaveNoViolations(); });
  });

  it('leaves the Monitor out while it is switched off', () => {
    draw({ monitor: undefined });
    expect(tabs()).toEqual(['Potencial', 'Municípios', 'Projeto', 'Camadas', 'Análises', 'Fontes']);
  });

  it('asks for no layer count until the layers are on screen', () => {
    const { unmount } = draw();
    expect(asked().filter((url) => url.includes('/infrastructure'))).toEqual([]);
    unmount();
    draw({ tab: 'layers', folded: true });
    expect(asked().filter((url) => url.includes('/infrastructure'))).toEqual([]);
  });

  it('asks for them once they are', () => {
    draw({ tab: 'layers' });
    expect(asked().some((url) => url.includes('/infrastructure/layers'))).toBe(true);
  });

  it('copies the address from the sources tab, and offers the export only where it is on', async () => {
    const writeText = jest.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const { unmount } = draw({ tab: 'sources', onOpenExport: noop });
    expect(screen.queryByRole('button', { name: 'Exportar' })).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copiar link' })); });
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(screen.getByRole('button', { name: 'Copiado' })).toBeInTheDocument();
    unmount();
    mockExport = true;
    const onOpenExport = jest.fn();
    draw({ tab: 'sources', onOpenExport });
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
    expect(onOpenExport).toHaveBeenCalled();
  });

  it.each(['potential', 'municipalities', 'project'] as const)('in a place without a calculation, says so in %s and nothing else', (tab) => {
    draw({ place: 'Paraná', national: true, tab, pending: <p>Cálculo em desenvolvimento.</p> });
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveTextContent('Cálculo em desenvolvimento.');
    expect(within(panel).queryByText('Campinas')).not.toBeInTheDocument();
    expect(within(panel).queryByText(/calculado para/i)).not.toBeInTheDocument();
  });

  it('takes a rail of 80 px, for the longest name and its margins, and a panel of 284 px', () => {
    expect(DOCK_WIDTH_CLASS).toEqual({ open: 'w-[364px]', folded: 'w-[80px]' });
  });
});
