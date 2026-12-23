/** The Análises tab: one large row per tool, in two groups. */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import AnalysesPanel from './AnalysesPanel';
import pt from '../../../messages/pt-BR.json';
import en from '../../../messages/en.json';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
let mockBeta = false;
jest.mock('@/lib/betaAccess', () => ({ useBetaAccess: () => mockBeta }));

const registry = [{
  ref: 'r:abate' as const, title: 'Abate e energia', question: 'Onde?', answer: '', xLabel: '', yLabel: '', answerCell: 8,
  xInvert: false, yInvert: false, source: null, layers: [],
}];
const setup = (props: Partial<React.ComponentProps<typeof AnalysesPanel>> = {}) => {
  const on = { onTool: jest.fn(), onQuestion: jest.fn(), onColorMode: jest.fn() };
  const view = render(
    <AnalysesPanel
      uf="SP"
      tools={['land', 'compare', 'cross', 'gather', 'similar', 'truck']}
      activeTool={null}
      activeQuestion={null}
      registry={[]}
      colorMode="biogas"
      {...on}
      {...props}
    />,
  );
  return { ...view, ...on };
};
const rows = (group: string) => within(screen.getByRole('list', { name: group })).getAllByRole('button');
const names = (group: string) =>
  rows(group).map((b) => b.getAttribute('aria-label') ?? document.getElementById(b.getAttribute('aria-labelledby')!)?.textContent);

beforeEach(() => { mockBeta = false; });

describe('AnalysesPanel', () => {
  it('gives each tool a row with its picture, its name and one short sentence', async () => {
    const { container } = setup();
    expect(names('Clique num município')).toEqual([
      'Solo em volta', 'Comparar dois', 'Achar parecidos', 'Alcance do caminhão', 'Reunir biomassa', 'Mistura C/N',
    ]);
    expect(names('Perguntas prontas')).toEqual([
      'Falta usina onde?', 'Onde instalar', 'Misturar resíduos', 'Onde se perde', 'Cruzar dados',
    ]);
    expect(screen.getByRole('button', { name: 'Achar parecidos' })).toHaveAccessibleDescription('Os 12 mais parecidos com ele');
    expect(screen.getByRole('button', { name: 'Falta usina onde?' })).toHaveAccessibleDescription('Muito metano, nenhuma usina');
    for (const row of [...rows('Clique num município'), ...rows('Perguntas prontas')]) expect(row.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each([['pt-BR', pt], ['en', en]])('uses the same names as the windows the tools open (%s)', (_locale, { Map: m }) => {
    const items = m.mapTools.items;
    expect([items.land.name, items.compare.name, items.similar.name, items.truck.name, items.gather.name, items.cross.name])
      .toEqual([m.landAround.toggle, m.compare.title, m.similar.name, m.truck.name, m.gather.name, m.cross.title]);
  });

  it('opens a tool, and closes the open one', () => {
    const { onTool, unmount } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Alcance do caminhão' }));
    expect(onTool).toHaveBeenCalledWith('truck');
    unmount();
    const again = setup({ activeTool: 'truck' });
    const on = screen.getByRole('button', { name: 'Alcance do caminhão' });
    expect(on).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(on);
    expect(again.onTool).toHaveBeenCalledWith(null);
  });

  it('opens a ready question in the cross window, with that question chosen', () => {
    const { onQuestion, onTool } = setup({ activeTool: 'cross', activeQuestion: 'siting' });
    fireEvent.click(screen.getByRole('button', { name: 'Falta usina onde?' }));
    expect(onQuestion).toHaveBeenCalledWith('lacuna');
    expect(screen.getByRole('button', { name: 'Onde instalar' })).toHaveAttribute('aria-pressed', 'true');
    // The general row is the window without a question.
    expect(screen.getByRole('button', { name: 'Cruzar dados' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Onde instalar' }));
    expect(onTool).toHaveBeenCalledWith(null);
  });

  it('lists the registry analyses an account may see after the ready questions', () => {
    const { onQuestion } = setup({ registry });
    expect(screen.getByRole('button', { name: 'Abate e energia' })).toHaveAccessibleDescription('Onde?');
    fireEvent.click(screen.getByRole('button', { name: 'Abate e energia' }));
    expect(onQuestion).toHaveBeenCalledWith('r:abate');
  });

  it('keeps the residue mix for signed-in readers, with the modes the state has', () => {
    const { unmount } = setup();
    expect(screen.getByRole('button', { name: /Mistura C\/N/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Mistura C\/N/ })).toHaveTextContent('entre para ver');
    unmount();
    mockBeta = true;
    const { onColorMode } = setup();
    fireEvent.click(screen.getByRole('button', { name: /Mistura C\/N/ }));
    const note = within(screen.getByRole('dialog'));
    expect(note.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Não mostrar', 'Tipologia de resíduo', 'Perfil C/N', 'Regime de nutrientes']);
    fireEvent.click(note.getByRole('radio', { name: 'Perfil C/N' }));
    expect(onColorMode).toHaveBeenCalledWith('cn_profile');
  });

  it('in Brasil turns off what needs a state, one click from São Paulo', () => {
    const onJump = jest.fn();
    setup({ uf: undefined, onJump });
    expect(screen.getByRole('button', { name: 'Solo em volta' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Falta usina onde?' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Ver São Paulo' }));
    expect(onJump).toHaveBeenCalled();
  });

  it('in another state says where the analyses work, without speaking of Brasil', () => {
    setup({ uf: undefined, onJump: jest.fn(), elsewhere: true });
    expect(screen.getByText(/As análises funcionam em São Paulo e Minas Gerais\./)).toBeInTheDocument();
    expect(screen.queryByText(/No Brasil/)).not.toBeInTheDocument();
  });
});
