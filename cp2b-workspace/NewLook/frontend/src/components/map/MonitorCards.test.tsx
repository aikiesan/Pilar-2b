/** The Monitor's cards: the largest, who changed most, and a place's own years. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { changeMap } from '@/lib/monitorYears';
import { ChangeLegend } from './CropLegend';
import { MonitorTopCard, PlaceYears } from './MonitorCards';
import MonitorTotal from './MonitorTotal';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const values = { a: 87000, b: 79000, c: 64000, d: 63000, e: 58000, f: 100, g: null };
const herd = (v: Record<string, number | null>) => ({ variable: 'bovino', values: v });
const card = (props = {}) => {
  const onPick = jest.fn();
  return { ...render(<MonitorTopCard what="Bovinos" unit="head" level="municipality" values={values} year={2024} nameOf={(c) => `Cidade ${c}`} onPick={onPick} {...props} />), onPick };
};

it('lists the five largest, and a row opens the place', async () => {
  const { container, onPick } = card();
  expect(screen.getByRole('heading', { name: 'Maiores municípios' })).toBeInTheDocument();
  expect(screen.getByText('Bovinos, 2024, cabeças')).toBeInTheDocument();
  expect(screen.getAllByRole('button').map((b) => b.textContent?.replace(/\u00a0/g, ' '))).toEqual(['Cidade a87 mil', 'Cidade b79 mil', 'Cidade c64 mil', 'Cidade d63 mil', 'Cidade e58 mil']);
  fireEvent.click(screen.getByRole('button', { name: /Cidade b/ }));
  expect(onPick).toHaveBeenCalledWith('b');
  expect(await axe(container)).toHaveNoViolations();
});

it('lists who grew and who fell while the map shows the change', () => {
  const changed = changeMap(herd({ a: 1000, b: 90000, c: 1 }), herd({ a: 56000, b: 63000, c: 1 }));
  card({ changed, span: [2014, 2024] });
  expect(screen.getByRole('heading', { name: 'Quem mais mudou' })).toBeInTheDocument();
  expect(screen.getByText('Bovinos, 2014 a 2024, cabeças')).toBeInTheDocument();
  expect(within(screen.getByText('Mais cresceu').parentElement!).getByRole('button')).toHaveTextContent('Cidade a+55 mil');
  expect(within(screen.getByText('Mais caiu').parentElement!).getByRole('button')).toHaveTextContent('Cidade b−27 mil');
});

it('has no card when nobody has a value', () => {
  const { container } = card({ values: { a: null, b: 0 } });
  expect(container).toBeEmptyDOMElement();
});

it('tells a place\'s change since the first bar, and says when that year has no value', () => {
  const points = (first: number | null) => [{ year: 2014, value: first }, { year: 2015, value: 95 }, { year: 2016, value: 90 }];
  const { rerender } = render(<PlaceYears points={points(100)} years={[2014, 2015, 2016]} year={2016} unit="ha" />);
  expect(screen.getByText('Desde 2014').nextSibling).toHaveTextContent('−10 (−10%)');
  rerender(<PlaceYears points={points(null)} years={[2014, 2015, 2016]} year={2016} unit="ha" />);
  expect(screen.getByText('Desde 2014').nextSibling).toHaveTextContent('sem valor em 2014');
});

it('names the classes of the change by their limits, and warns about SNIS', () => {
  const many = (f: (i: number) => number) => Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`m${i}`, f(i)]));
  render(
    <ChangeLegend map={changeMap(herd(many(() => 5000)), herd(many((i) => 5000 + (i + 1) * 10)))} unit="t" title="Lixo, mudança" scopeLabel="toneladas, 2014 a 2022" note="Pode refletir só quais cidades informaram." />,
  );
  expect(screen.getAllByRole('listitem').map((r) => r.textContent?.replace(/\u00a0/g, ' '))).toEqual([
    'subiu mais de 800', 'subiu 300 a 800', 'mudou menos de 300', 'caiu 300 a 800', 'caiu mais de 800', 'sem valor em um dos anos',
  ]);
  expect(screen.getByText('Pode refletir só quais cidades informaram.')).toBeInTheDocument();
});

it('gives the total, its change and the state\'s share of Brazil', () => {
  const total = { value: 5445273, since: -0.0218, sinceYear: 2014, share: 0.5384, reported: null };
  const { rerender } = render(<MonitorTotal years={{ total, unit: 'ha', year: 2024 }} />);
  expect(screen.getByTestId('monitor-total')).toHaveTextContent('5,4 mi hectares−2,2% desde 2014, 53,8% do Brasil');
  // 205 ha of 10 million is not "0%"; a true zero is.
  rerender(<MonitorTotal years={{ total: { ...total, share: 0.00002 }, unit: 'ha', year: 2024 }} />);
  expect(screen.getByTestId('monitor-total')).toHaveTextContent(', <0,1% do Brasil');
  rerender(<MonitorTotal years={{ total: { ...total, value: 0, share: 0 }, unit: 'ha', year: 2024 }} />);
  expect(screen.getByTestId('monitor-total')).toHaveTextContent(', 0% do Brasil');
  rerender(<MonitorTotal years={{ total: { ...total, since: null, share: null }, unit: 'ha', year: 2014 }} />);
  expect(screen.getByTestId('monitor-total')).toHaveTextContent('em 2014');
});
