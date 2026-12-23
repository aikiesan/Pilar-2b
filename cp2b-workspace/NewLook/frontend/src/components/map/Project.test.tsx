/** The Projeto tab and its card. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import type { GatherResult } from '@/lib/gather';
import ProjectCard, { type ProjectCardProps } from './ProjectCard';
import ProjectPanel, { type ProjectPanelProps } from './ProjectPanel';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/navigation', () => ({ Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));

const panel = (props: Partial<ProjectPanelProps> = {}) => {
  const on = { onRadius: jest.fn(), onSources: jest.fn(), onTake: jest.fn(), onTruck: jest.fn(), onJump: jest.fn() };
  return {
    ...render(
      <ProjectPanel access="allowed" place={null} radius={50} amounts={null} sources={['agricultural', 'livestock', 'urban']} take={100} {...on} {...props} />,
    ),
    ...on,
  };
};

describe('the panel', () => {
  it('asks the four questions, with what is there from each origin', async () => {
    const { container, onRadius, onSources, onTake, onTruck } = panel({ place: 'Campinas, SP', amounts: { agricultural: 67.7e6, livestock: 35.1e6, urban: 38.8e6 }, sources: ['agricultural', 'urban'] });
    expect(screen.getByText('Campinas, SP')).toBeInTheDocument();
    expect(screen.getByText('linha reta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '100 km' }));
    expect(onRadius).toHaveBeenCalledWith(100);
    const cattle = screen.getByRole('checkbox', { name: 'Pecuária' });
    expect(cattle).not.toBeChecked();
    expect(cattle).toHaveAccessibleDescription('35,1');
    fireEvent.click(cattle);
    expect(onSources).toHaveBeenLastCalledWith(['agricultural', 'livestock', 'urban']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Agrícola' }));
    expect(onSources).toHaveBeenLastCalledWith(['urban']);
    fireEvent.click(screen.getByRole('button', { name: '25%' }));
    expect(onTake).toHaveBeenCalledWith(25);
    fireEvent.click(screen.getByRole('button', { name: /Alcance do caminhão/ }));
    expect(onTruck).toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('numbers its four steps', () => {
    panel();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['1Escolha o lugar', '2Até onde buscar', '3O que usar', '4Quanto a usina recebe']);
    expect(screen.getByRole('button', { name: '50 km' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Tudo' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('a pending account reads its own message, with no controls', () => {
    panel({ access: 'pending' });
    expect(screen.getByText('Seu pedido de acesso está em análise')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('asks for a click before the plant is placed', () => {
    panel();
    expect(screen.getByText('Clique no mapa para pôr a usina')).toBeInTheDocument();
  });

  it('signed out, says what it does and offers sign-in, with no controls and no truck sites', () => {
    panel({ access: 'sign_in' });
    expect(within(screen.getByRole('list')).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '1. Escolha o lugarUm clique no mapa', '2. Até onde buscar25, 50 ou 100 km em volta', '3. O que usarLavoura, gado ou cidade', '4. Veja o resultadoBiometano por ano e energia',
    ]);
    expect(screen.getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir acesso' })).toHaveAttribute('href', '/register');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/caminhão/)).not.toBeInTheDocument();
  });

  it('while the account is checked, waits with no controls and no truck sites', () => {
    panel({ access: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent('carregando');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/caminhão/)).not.toBeInTheDocument();
  });

  it('comes back from sign-in to the same plant and choices', () => {
    window.history.replaceState(null, '', '/map?scope=sp&tool=gather&hub=3509502&radius=100&use=urban&take=25');
    panel({ access: 'sign_in' });
    const back = decodeURIComponent(decodeURIComponent(screen.getByRole('link', { name: 'Entrar' }).getAttribute('href')!));
    for (const part of ['scope=sp', 'tool=gather', 'hub=3509502', 'radius=100', 'use=urban', 'take=25']) expect(back).toContain(part);
    window.history.replaceState(null, '', '/map?tool=gather&lat=-22.9000&lng=-47.0600&radius=25');
    panel({ access: 'sign_in' });
    expect(decodeURIComponent(decodeURIComponent(screen.getAllByRole('link', { name: 'Entrar' })[1].getAttribute('href')!))).toContain('lat=-22.9000&lng=-47.0600&radius=25');
    window.history.replaceState(null, '', '/');
  });

  it('says where it works from Brasil, and what counts in Minas Gerais', () => {
    const { onJump, unmount } = panel({ national: true });
    fireEvent.click(screen.getByRole('button', { name: 'Ver São Paulo' }));
    expect(onJump).toHaveBeenCalled();
    unmount();
    panel({ noBiomethane: true });
    expect(screen.getByText(/só os municípios de São Paulo contam/)).toBeInTheDocument();
  });
});

describe('the card', () => {
  const plan: GatherResult = {
    members: Array.from({ length: 36 }, (_, i) => ({ code: String(3500000 + i), name: 'x', lat: 0, lng: 0, km: 1, biomethane: 1, bySource: { agricultural: 1, livestock: 0, urban: 0, unsplit: 0 }, dominant: 'agricultural' as const })),
    total: 141.6e6, bySource: { agricultural: 67.7e6, livestock: 35.1e6, urban: 38.8e6, unsplit: 0 },
    top: ['Campinas', 'Mogi Mirim', 'Limeira', 'Itu', 'Salto'].map((name, i) => ({ code: String(i), name, amount: (20 - i) * 1e6, share: 0.1 })),
    withoutData: 0, crossesBorder: false,
  };
  const card = (props: Partial<ProjectCardProps> = {}) =>
    render(<ProjectCard place="Campinas" radius={50} plan={plan} pipelineKm={2.8} calculatorHref="/calculator?m=3509502&a=sugarcane" onClose={jest.fn()} {...props} />);

  it('answers with the total, the power, the origins, the pipeline and four names', async () => {
    const { container } = card();
    expect(screen.getByRole('heading', { name: 'Usina em Campinas' })).toBeInTheDocument();
    expect(screen.getByText('36 municípios paulistas a até 50 km')).toBeInTheDocument();
    expect(screen.getByText(/61,2 MW/)).toBeInTheDocument();
    expect(screen.getByText('Gasoduto mais perto do centro de Campinas')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Quem mais contribui' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Campinas20', 'Mogi Mirim19', 'Limeira18', 'Itu17']);
    expect(screen.getByRole('link', { name: 'Simular na calculadora' })).toHaveAttribute('href', '/calculator?m=3509502&a=sugarcane');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no calculator where it takes no place, and says when there is nothing', () => {
    card({ calculatorHref: null, plan: { ...plan, total: 0, top: [], bySource: { agricultural: 0, livestock: 0, urban: 0, unsplit: 0 } } });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Nenhum biometano a até 50 km com estas escolhas.')).toBeInTheDocument();
  });

  it('says how many of them the total counts, when some have no biomethane', () => {
    const { unmount } = card({ plan: { ...plan, crossesBorder: true, withoutData: 30 } });
    expect(screen.getByText('6 entram na conta; 30 sem dado')).toBeInTheDocument();
    unmount();
    card({ plan: { ...plan, total: 0, top: [], withoutData: 36 } });
    expect(screen.getByText('Nenhum entra na conta: 36 sem dado')).toBeInTheDocument();
  });

  it('names no state when nothing is in reach', () => {
    card({ place: null, plan: { ...plan, members: [], total: 0, top: [] } });
    expect(screen.getByText('Nenhum município a até 50 km')).toBeInTheDocument();
    expect(screen.queryByText(/paulista|mineiro/)).not.toBeInTheDocument();
  });

  it('says which states are counted', () => {
    const { unmount } = card({ plan: { ...plan, crossesBorder: true } });
    expect(screen.getByText('36 municípios de SP e MG a até 50 km')).toBeInTheDocument();
    expect(screen.queryByText(/na conta/)).not.toBeInTheDocument();
    unmount();
    card({ pipelineKm: undefined });
    expect(screen.getByText('carregando')).toBeInTheDocument();
  });
});
