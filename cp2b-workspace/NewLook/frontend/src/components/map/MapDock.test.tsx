/**
 * The docked panel's shell: a rail with seven tabs and, beside it, the chosen
 * tab's heading and content. Folded, only the rail stays.
 */
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import MapDock, { MAP_PANEL_TABS, type MapPanelTab } from './MapDock';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const NAMES = ['Potencial', 'Monitor', 'Municípios', 'Projeto', 'Camadas', 'Análises', 'Fontes'];
const panel = (title: string, body: string) => ({ title, subtitle: 'São Paulo', body: <p>{body}</p> });

function Host({ startFolded = false, tabs }: { startFolded?: boolean; tabs?: readonly MapPanelTab[] }) {
  const [tab, setTab] = useState<MapPanelTab>('potential');
  const [folded, setFolded] = useState(startFolded);
  return (
    <MapDock
      label="Biomassa · São Paulo"
      tabs={tabs}
      tab={tab}
      onTabChange={setTab}
      folded={folded}
      onFoldedChange={setFolded}
      panels={{
        potential: panel('Potencial', 'controles'),
        monitor: panel('Biomass Monitor', 'monitor aqui'),
        municipalities: panel('Municípios', 'ranking aqui'),
        project: panel('Projeto', 'usina aqui'),
        layers: panel('Mapa base e camadas', 'camadas aqui'),
        analyses: panel('Análises', 'ferramentas aqui'),
        sources: panel('Fontes', 'fontes aqui'),
      }}
      guide={<button type="button">Guia</button>}
    />
  );
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('MapDock', () => {
  it('has the seven tabs in order, the first one on, and names its panel after it', async () => {
    const { container } = render(<Host />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(NAMES);
    expect(MAP_PANEL_TABS).toHaveLength(7);
    expect(tab('Potencial')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Potencial' })).toHaveTextContent('controles');
    expect(screen.getByRole('heading', { name: 'Potencial' })).toBeVisible();
    expect(screen.getByText('camadas aqui')).not.toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('moves through the tabs with the arrows, Home and End, and only the selected one is in the tab order', () => {
    render(<Host />);
    fireEvent.keyDown(tab('Potencial'), { key: 'ArrowDown' });
    expect(tab('Monitor')).toHaveFocus();
    expect(tab('Monitor')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Potencial')).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(tab('Monitor'), { key: 'End' });
    expect(tab('Fontes')).toHaveFocus();
    fireEvent.keyDown(tab('Fontes'), { key: 'ArrowDown' });
    expect(tab('Potencial')).toHaveFocus();
    fireEvent.keyDown(tab('Potencial'), { key: 'ArrowUp' });
    expect(tab('Fontes')).toHaveFocus();
    fireEvent.keyDown(tab('Fontes'), { key: 'Home' });
    expect(tab('Potencial')).toHaveFocus();
  });

  it('leaves out a tab the map does not offer (the Monitor switched off)', () => {
    render(<Host tabs={['potential', 'layers', 'analyses', 'sources']} />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Potencial', 'Camadas', 'Análises', 'Fontes']);
    expect(screen.queryByText('monitor aqui')).not.toBeInTheDocument();
    fireEvent.keyDown(tab('Potencial'), { key: 'ArrowDown' });
    expect(tab('Camadas')).toHaveFocus();
  });

  it('folds from the top of the panel and opens from the top of the rail, the focus following the button', () => {
    render(<Host />);
    const fold = screen.getByRole('button', { name: 'Recolher painel' });
    expect(screen.getByRole('tabpanel')).toContainElement(fold);
    fold.focus();
    fireEvent.click(fold);
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Guia' })).toBeInTheDocument();
    const open = screen.getByRole('button', { name: 'Expandir painel' });
    expect(open).toHaveFocus();
    // At the top of the rail, before the tabs.
    expect(open.compareDocumentPosition(tab('Potencial'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.click(open);
    expect(screen.getByRole('button', { name: 'Recolher painel' })).toHaveFocus();
  });

  it('opens again on the tab the reader picks from the rail', () => {
    render(<Host startFolded />);
    fireEvent.click(tab('Camadas'));
    expect(screen.getByRole('tabpanel', { name: 'Camadas' })).toHaveTextContent('camadas aqui');
  });
});
