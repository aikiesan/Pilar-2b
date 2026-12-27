/** The Monitor tab: one sector open at a time, then what to show, the year and, in Brasil, the division. */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import MonitorPanel from './MonitorPanel';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/navigation', () => ({ Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a> }));
const mockFeed = jest.fn();
jest.mock('@/features/monitor/api/queries', () => ({ useEmptyFeedstocks: (vars: string[], uf?: string) => mockFeed(vars, uf) }));

const crops = [
  { code: 'soybean', has_residue: true, has_observed: true },
  { code: 'sugarcane', has_residue: true, has_observed: true },
  { code: 'cotton', has_residue: false, has_observed: true },
];
const setup = (props: Partial<React.ComponentProps<typeof MonitorPanel>> = {}) => {
  const on = { onChange: jest.fn(), onFeedChange: jest.fn(), onBack: jest.fn() };
  const { onFeedChange } = on;
  const view = render(
    <MonitorPanel
      uf="SP"
      place="São Paulo"
      crops={crops}
      pick={{ crop: null, qty: 'area', year: null, source: 'pam' }}
      years={[]}
      preliminaryYears={[]}
      hasSatellite={false}
      onChange={on.onChange}
      onBack={on.onBack}
      feed={{ pick: { variable: null, year: null }, years: [], off: {}, onChange: onFeedChange }}
      {...props}
    />,
  );
  return { ...view, ...on };
};
const sector = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
const soy = { crop: 'soybean', qty: 'area' as const, year: 2023, source: 'pam' as const };

beforeEach(() => mockFeed.mockReturnValue(new Set()));

describe('MonitorPanel', () => {
  it('has the five sectors in every scope, one open at a time', () => {
    setup();
    for (const s of ['Agricultura', 'Pecuária', 'Urbano', 'Aquicultura', 'Silvicultura']) expect(sector(s)).toBeInTheDocument();
    expect(sector('Agricultura')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(sector('Pecuária'));
    expect(sector('Agricultura')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('radio', { name: 'Bovinos' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Soja' })).not.toBeInTheDocument();
  });

  it('walks the reader through three steps, the third only once a product is chosen', () => {
    const { unmount } = setup();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['1. Escolha o setor', '2. Escolha o produto']);
    // Nothing is chosen for the reader.
    for (const product of screen.getAllByRole('radio')) expect(product).not.toBeChecked();
    expect(sector('Agricultura')).toHaveTextContent('3');
    fireEvent.click(sector('Agricultura'));
    expect(screen.queryByRole('heading', { name: '2. Escolha o produto' })).not.toBeInTheDocument();
    unmount();
    setup({ pick: soy, years: [2022, 2023] });
    expect(screen.getByRole('heading', { name: '3. Veja no tempo' })).toBeInTheDocument();
    expect(screen.getByText('São Paulo')).toBeInTheDocument();
  });

  it.each([
    ['area' as const, 'ha', 'hectares de soja em 2023'],
    ['residue' as const, 't', 'toneladas de resíduo de soja em 2023'],
  ])('says the total in words (%s)', (qty, unit, words) => {
    const info = { bars: [], loading: false, unit, partial: false, year: 2023, total: { value: 1_400_000, since: 0.2, sinceYear: 2014, share: 0.03, reported: null }, span: null, changed: undefined };
    setup({ pick: { ...soy, qty }, years: [2023], time: { info, change: false, onChangeMode: jest.fn(), playing: false, onPlay: jest.fn() } as never });
    const total = screen.getByTestId('monitor-total');
    expect(total).toHaveTextContent(/1,4\smi/);
    expect(total).toHaveTextContent(words);
    expect(total).toHaveTextContent('+20% desde 2014');
  });

  it.each([[false], [true]])('says beside the bars that they may only show who answered SNIS (change: %s)', (change) => {
    const bars = [{ year: 2014, value: 1, share: 0.5 }, { year: 2022, value: 2, share: 1 }];
    const time = (partial: boolean) =>
      ({ info: { bars, partial, total: null, unit: 't', year: 2022, span: [2014, 2022], loading: false }, change, playing: false, onChangeMode: jest.fn(), onPlay: jest.fn() }) as unknown as React.ComponentProps<typeof MonitorPanel>['time'];
    const feed = { pick: { variable: 'rdo_rpu_coletado' as const, year: 2022 }, years: [2014, 2022], off: {}, onChange: jest.fn() };
    const { unmount } = setup({ feed, time: time(true) });
    expect(screen.getByText('Pode refletir só quais cidades informaram.')).toBeInTheDocument();
    unmount();
    setup({ feed: { ...feed, pick: { variable: 'bovino', year: 2022 } }, time: time(false) });
    expect(screen.queryByText('Pode refletir só quais cidades informaram.')).not.toBeInTheDocument();
  });

  it('paints a crop or a herd', () => {
    const { onChange, onFeedChange } = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Soja' }));
    expect(onChange).toHaveBeenCalledWith({ crop: 'soybean' });
    fireEvent.click(sector('Pecuária'));
    fireEvent.click(screen.getByRole('radio', { name: 'Suínos' }));
    expect(onFeedChange).toHaveBeenCalledWith({ variable: 'suino_total', year: null });
  });

  it('offers only the quantities the biomass has, and walks the years', async () => {
    const { container, onChange } = setup({ pick: { ...soy, crop: 'cotton' }, years: [2022, 2023, 2024] });
    const show = within(screen.getByRole('group', { name: 'Mostrar' }));
    expect(show.getAllByRole('button').map((b) => b.textContent)).toEqual(['Área', 'Produção']);
    fireEvent.click(screen.getByRole('button', { name: 'Ano seguinte' }));
    expect(onChange).toHaveBeenCalledWith({ year: 2024 });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('offers the area by IBGE, by satellite or their ratio, only where there is satellite area', () => {
    const { unmount, onChange } = setup({ pick: soy, years: [2023], hasSatellite: true });
    const group = screen.getByRole('group', { name: 'Área segundo' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['IBGE', 'Satélite', 'Razão']);
    expect(within(group).getByRole('button', { name: 'IBGE' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(group).getByRole('button', { name: 'Satélite' }));
    expect(onChange).toHaveBeenCalledWith({ source: 'mapbiomas' });
    fireEvent.click(within(group).getByRole('button', { name: 'Razão' }));
    expect(onChange).toHaveBeenCalledWith({ source: 'ratio' });
    fireEvent.click(screen.getByRole('button', { name: 'Sobre: Área segundo' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Os dois números podem ser diferentes');
    expect(screen.getByRole('dialog')).toHaveTextContent('Abaixo de 1');
    unmount();
    setup({ pick: soy, years: [2023], hasSatellite: false });
    expect(screen.queryByRole('group', { name: 'Área segundo' })).not.toBeInTheDocument();
  });

  it('keeps the ratio in sight, off, with the reason where the two sources share no year', () => {
    const { onChange } = setup({ pick: soy, years: [2023], hasSatellite: true, hasRatio: false });
    fireEvent.click(within(screen.getByRole('group', { name: 'Área segundo' })).getByRole('button', { name: 'Razão' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('Sem razão: as duas fontes não têm um ano em comum.')).toBeInTheDocument();
  });

  it('links to the same view on the Monitor page, for a crop', () => {
    const { unmount } = setup({ pick: soy, years: [2023], monitorHref: '/monitor?crop=soybean' });
    expect(screen.getByRole('link', { name: 'Abrir no Monitor de Biomassa' })).toHaveAttribute('href', expect.stringContaining('/monitor?crop=soybean'));
    unmount();
    setup({ pick: soy, years: [2023] });
    expect(screen.queryByRole('link', { name: 'Abrir no Monitor de Biomassa' })).not.toBeInTheDocument();
  });

  it('keeps a biomass the state does not have in sight, off, with the reason; only the open sector is checked', () => {
    mockFeed.mockImplementation((vars: string[]) => new Set(vars.includes('aquicultura_camarao') ? ['aquicultura_camarao'] : []));
    const { onFeedChange } = setup();
    expect(mockFeed).toHaveBeenLastCalledWith([], 'SP');
    fireEvent.click(sector('Aquicultura'));
    const shrimp = screen.getByRole('radio', { name: 'Camarão' });
    expect(shrimp).toHaveAccessibleDescription('não há em SP');
    fireEvent.click(shrimp);
    expect(onFeedChange).not.toHaveBeenCalled();
  });

  it('keeps a crop the place does not have in sight, off, with the reason', () => {
    const { onChange, unmount } = setup({ uf: 'AP', place: 'Amapá', pick: soy, years: [2023], missingCrops: new Set(['cotton']) });
    const cotton = screen.getByRole('radio', { name: 'Algodão' });
    expect(cotton).toHaveAccessibleDescription('não há em AP');
    fireEvent.click(cotton);
    expect(onChange).not.toHaveBeenCalled();
    unmount();
    setup({ uf: 'sul', place: 'Sul', pick: soy, years: [2023], missingCrops: new Set(['cotton']) });
    expect(screen.getByRole('radio', { name: 'Algodão' })).toHaveAccessibleDescription('não há na região');
  });

  it('asks for an account for planted forest, and keeps it out of Brasil', () => {
    const feed = { pick: { variable: null, year: null }, years: [], onChange: jest.fn() };
    const { unmount } = setup({ feed: { ...feed, off: { silviculture: 'sign_in' } } });
    fireEvent.click(sector('Silvicultura'));
    expect(screen.getByRole('radio', { name: 'Florestas plantadas' })).toHaveAccessibleDescription('entre para ver');
    unmount();
    setup({ uf: undefined, place: 'Brasil', feed: { ...feed, off: { silviculture: 'scope' } } });
    fireEvent.click(sector('Silvicultura'));
    expect(screen.getByRole('radio', { name: 'Florestas plantadas' })).toHaveAccessibleDescription('SP e MG');
  });

  it('in Brasil divides by municipality, region or state', () => {
    const onLevel = jest.fn();
    setup({ uf: undefined, place: 'Brasil', pick: soy, years: [2023], onBack: undefined, level: { value: 'municipality', onChange: onLevel } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Dividir por' })).getByRole('button', { name: 'Estado' }));
    expect(onLevel).toHaveBeenCalledWith('uf');
    expect(screen.queryByRole('button', { name: 'Voltar ao potencial' })).not.toBeInTheDocument();
  });

  it('opens on the sector that is painted, and gives the potential back', () => {
    const { onBack } = setup({ feed: { pick: { variable: 'bovino', year: 2024 }, years: [2023, 2024], off: {}, onChange: jest.fn() } });
    expect(sector('Pecuária')).toHaveAttribute('aria-expanded', 'true');
    expect(sector('Pecuária')).toHaveTextContent('Bovinos');
    expect(screen.getByRole('radio', { name: 'Bovinos' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Efetivo (cabeças)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao potencial' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('says when the painted view has no value in the state', () => {
    setup({ pick: { ...soy, crop: 'cotton', source: 'mapbiomas' }, years: [2023], hasSatellite: true, empty: true });
    expect(screen.getByText('Sem valor em São Paulo neste ano.')).toBeInTheDocument();
  });

  it('does not say it of the year while the change between two others is painted', () => {
    const info = { bars: [], loading: false, unit: 'ha', partial: false, year: 2023, total: null, span: [2022, 2023], changed: undefined };
    setup({ pick: { ...soy, crop: 'cotton', source: 'mapbiomas' }, years: [2022, 2023, 2024], hasSatellite: true, empty: true, time: { info, change: true, onChangeMode: jest.fn(), playing: false, onPlay: jest.fn() } as never });
    expect(screen.getByText('2022 a 2023')).toBeInTheDocument();
    expect(screen.queryByText('Sem valor em São Paulo neste ano.')).not.toBeInTheDocument();
  });
});
