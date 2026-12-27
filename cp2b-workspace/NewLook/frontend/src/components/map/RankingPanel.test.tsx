/** The Municípios tab: ten a page, by origin, and the page of the picked place. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import RankingPanel, { type RankingPanelProps } from './RankingPanel';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const rows = Array.from({ length: 20 }, (_, i) => ({ code: String(3500000 + i), name: `Cidade ${i + 1}`, value: (20 - i) * 6_000_000, position: i + 1 }));
const setup = (props: Partial<RankingPanelProps> = {}) => {
  const on = { onMeasure: jest.fn(), onPick: jest.fn(), onJump: jest.fn() };
  const ui = (more: Partial<RankingPanelProps> = {}) => <RankingPanel rows={rows} measure="total" picked={null} place="São Paulo" {...on} {...props} {...more} />;
  const view = render(ui());
  return { ...view, ...on, again: (more: Partial<RankingPanelProps>) => view.rerender(ui(more)) };
};
const listed = () => within(screen.getByRole('list')).getAllByRole('button').map((b) => b.textContent);

it('shows ten a page, each with position, name and value', async () => {
  const { container } = setup();
  expect(screen.getByRole('heading', { name: 'Os 10 maiores' })).toBeInTheDocument();
  expect(screen.getByText('1 a 10 de 20')).toBeInTheDocument();
  expect(listed()).toHaveLength(10);
  expect(listed()[0]).toBe('1Cidade 1120');
  expect(listed()[9]).toMatch(/^10Cidade 1066/);
  expect(screen.getByRole('button', { name: 'Anteriores' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Próximos 10' }));
  expect(listed()).toHaveLength(10);
  expect(screen.getByRole('heading', { name: 'Do 11º ao 20º' })).toBeInTheDocument();
  expect(screen.getByText('11 a 20 de 20')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Próximo/ })).toBeDisabled();
  expect(await axe(container)).toHaveNoViolations();
});

it('offers on the next button only as many as are left', () => {
  setup({ rows: rows.slice(0, 13) });
  expect(screen.getByRole('button', { name: 'Próximos 3' })).toBeEnabled();
});

it('says the scenario the values are of', () => {
  setup({ scenarioLabel: 'Real' });
  expect(screen.getByText('Biometano, cenário Real')).toBeInTheDocument();
});

it('opens a place, changes the origin, and goes to the page of a place picked on the map', () => {
  const { onPick, onMeasure, again } = setup();
  fireEvent.click(screen.getByRole('button', { name: /Cidade 2/ }));
  expect(onPick).toHaveBeenCalledWith('3500001');
  fireEvent.click(screen.getByRole('button', { name: 'Pecuária' }));
  expect(onMeasure).toHaveBeenCalledWith('livestock');
  again({ picked: '3500017' });
  expect(screen.getByRole('button', { name: /Cidade 18/ })).toHaveAttribute('aria-current', 'true');
  // The reader may still turn the page.
  fireEvent.click(screen.getByRole('button', { name: 'Anteriores' }));
  expect(listed()).toHaveLength(10);
  expect(listed()[0]).toMatch(/^1Cidade 1/);
});

it.each([
  [{ national: true }, 'O ranking funciona em São Paulo.'],
  [{ rows: [], place: 'Minas Gerais' }, /Minas Gerais ainda não tem biometano calculado/],
])('says where it works, and offers São Paulo', (props, line) => {
  const { onJump } = setup(props);
  expect(screen.getByText(line)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ver São Paulo' }));
  expect(onJump).toHaveBeenCalled();
});

it('does not say a state has none while it loads', () => {
  setup({ rows: [], loading: true });
  expect(screen.getByRole('status')).toHaveTextContent('Carregando os municípios');
});
