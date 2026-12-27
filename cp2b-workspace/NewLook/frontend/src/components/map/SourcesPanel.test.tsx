/** The Fontes tab: every registered source the map can show, those on the map first. */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import SourcesPanel from './SourcesPanel';
import { sourceCatalog } from '@/test/fixtures/sourceCatalog';
import type { SourceCatalog } from '@/lib/dataSources';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/navigation', () => ({ Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
let mockCatalog: SourceCatalog | null;
jest.mock('@/hooks/useDataSources', () => ({ ...jest.requireActual('@/hooks/useDataSources'), useDataSources: () => mockCatalog }));

const ibge = (key: string, short: string, date: string) => ({ ...sourceCatalog.sources.ibge_malha_municipal, key, short, title: `${short}, título`, date });
const full: SourceCatalog = {
  ...sourceCatalog,
  sources: {
    ...sourceCatalog.sources,
    ibge_pam: ibge('ibge_pam', 'IBGE, PAM', '2023'),
    ibge_ppm: ibge('ibge_ppm', 'IBGE, PPM', '2024'),
    snis: { ...ibge('snis', 'SNIS 2022', '2022'), publisher: 'Ministério das Cidades' },
  },
};
const list = (name: string) => within(screen.getByRole('list', { name }));
const setup = (props: Partial<React.ComponentProps<typeof SourcesPanel>> = {}) =>
  render(<SourcesPanel layerIds={['municipalities', 'biogas_plant']} visibleLayerIds={[]} potentialOn={false} monitorOn={null} truckOn={false} {...props} />);

beforeEach(() => { mockCatalog = full; });

describe('SourcesPanel', () => {
  it('puts what is on the map first, once, and the rest under its tab', async () => {
    const { container } = setup({ potentialOn: true, visibleLayerIds: ['municipalities', 'biogas_plant'] });
    expect(list('No mapa agora').getAllByRole('button').map((b) => b.textContent)).toEqual([
      expect.stringContaining('CP2b v5.1'), expect.stringContaining('IBGE, malha 2025'), expect.stringContaining('MapBiomas 10.1'),
    ]);
    expect(screen.queryByRole('list', { name: 'No Potencial' })).not.toBeInTheDocument();
    expect(list('No Monitor').getAllByRole('button')).toHaveLength(3);
    // The satellite areas and planted forest: Collection 11, which the registry does not have (its land-use entry is Collection 10).
    expect(list('No Monitor').getByText(/MapBiomas Collection 11/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has both sources of the ratio on the map', () => {
    setup({ monitorOn: { key: 'ibge_pam', year: 2024, alongside: 'MapBiomas Collection 11' } });
    const now = list('No mapa agora');
    expect(now.getByRole('button', { name: /PAM/ })).toHaveTextContent('2024');
    expect(now.getByText(/MapBiomas Collection 11/)).toBeInTheDocument();
    expect(list('No Monitor').queryByText(/MapBiomas Collection 11/)).not.toBeInTheDocument();
  });

  it('says what the data is first, then who publishes it and the date', () => {
    setup();
    const first = (name: string, row: RegExp) => list(name).getByRole('button', { name: row }).textContent;
    expect(first('No Potencial', /CP2b/)).toMatch(/^Potencial de biogásCP2b v5\.1, /);
    // The short name already says IBGE and the year.
    expect(first('No Potencial', /malha/)).toBe('Limites dos municípiosIBGE, malha 2025');
    expect(first('No Monitor', /SNIS/)).toBe('Lixo e esgotoSNIS 2022, Ministério das Cidades');
  });

  it('leads with the source’s own name when the list has a source this page does not know', () => {
    mockCatalog = { ...full, sources: { ...full.sources, novo: ibge('novo', 'Base nova', '2026') }, layers: { ...full.layers, biogas_plant: ['novo'] } };
    setup();
    expect(list('Nas camadas').getByRole('button', { name: /Base nova/ }).textContent).toMatch(/^Base nova/);
  });

  it('gives the Monitor the year of the map’s own answer, never the registry’s', () => {
    setup({ monitorOn: { key: 'ibge_pam', year: 2024 } });
    const row = list('No mapa agora').getByRole('button', { name: /IBGE, PAM/ });
    expect(row).toHaveTextContent('no mapa: 2024');
    fireEvent.click(row);
    const note = screen.getByRole('dialog');
    expect(note).toHaveTextContent('IBGE, PAM, título');
    expect(note).not.toHaveTextContent('2023');
    expect(list('No Monitor').getByRole('button', { name: /SNIS/ })).not.toHaveTextContent('no mapa');
  });

  it('names a source the registry does not have as the map’s own answer does', () => {
    setup({ monitorOn: { key: null, label: 'MapBiomas Collection 11', year: 2025 } });
    const row = list('No mapa agora').getByText(/MapBiomas Collection 11/).closest('li');
    expect(row).toHaveTextContent('no mapa: 2025');
    expect(screen.getAllByText(/MapBiomas Collection 11/)).toHaveLength(1);
  });

  it('shows no year where the registry has none', () => {
    setup();
    expect(list('Nas camadas').getByRole('button', { name: /MapBiomas 10\.1/ }).textContent).not.toMatch(/20\d\d/);
  });

  it('opens the whole citation with its link', () => {
    setup();
    fireEvent.click(list('No Potencial').getByRole('button', { name: /malha 2025/ }));
    const note = within(screen.getByRole('dialog'));
    expect(note.getByRole('link')).toHaveAttribute('href', full.sources.ibge_malha_municipal.url!);
  });

  it('credits the roads while the truck reach is on, in the tool’s own words', () => {
    setup({ truckOn: true });
    fireEvent.click(screen.getByRole('button', { name: /Rotas de caminhão/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('OpenStreetMap');
  });

  it('says so when the registry could not be read, and still leads to the data page', () => {
    mockCatalog = null;
    setup();
    expect(screen.getByText('A lista de fontes não carregou.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Página de dados' })).toHaveAttribute('href', '/data');
  });
});
