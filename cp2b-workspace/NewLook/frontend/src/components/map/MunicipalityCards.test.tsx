/** The Municípios tab's cards: one place, and two side by side. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { municipalityProps } from '@/test/fixtures/municipality';
import { getMetricSpec } from '@/lib/mapMetrics';
import type { SitingIndicators } from '@/lib/mapAnalyses';
import type { MunicipalityFeature } from '@/types/geospatial';
import { CompareCard, MunicipalityCard } from './MunicipalityCards';
import { useMillions } from './useMillions';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/navigation', () => ({ Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));

const feature = (code: string, name: string, cane: number | null, cattle = 0, rsu = 0) => ({
  type: 'Feature', geometry: null,
  properties: municipalityProps({
    ibge_code: code, name,
    ch4_cp2b_n4_m3_year: cane === null ? null : cane + cattle + rsu,
    ch4_cp2b_n4_sugarcane_m3_year: cane, ch4_cp2b_n4_cattle_m3_year: cattle, ch4_cp2b_n4_rsu_m3_year: rsu,
  } as never),
}) as unknown as MunicipalityFeature;
const campinas = feature('3509502', 'Campinas', 20e6, 5e6, 60e6);
const jau = feature('3525300', 'Jaú', 90e6, 5e6, 5e6);
const zero = feature('3500105', 'Zerada', 0);
const blank = feature('3500204', 'Sem número', null);
const features = [campinas, jau, zero, blank];
const siting = {
  '3509502': { biogas_plants: 0, ethanol_plants: 0, pipeline_km: 2.8 },
  '3525300': { biogas_plants: 2, ethanol_plants: 0, pipeline_km: 41 },
} as unknown as SitingIndicators;
const data = { features, scenario: 'real' as const, siting, sitingState: 'ready' as const };
const text = (el: HTMLElement) => el.textContent!.replace(/\u00a0/g, ' ');

function Millions({ of }: { of: number }) { return <i data-testid="expected">{useMillions()(of)}</i>; }

it('gives the total, the rank, the origins and what is near', async () => {
  const on = { onCompare: jest.fn(), onProject: jest.fn(), onOpenProfile: jest.fn(), onClose: jest.fn() };
  const { container } = render(<MunicipalityCard feature={campinas} {...data} {...on} />);
  expect(screen.getByRole('heading', { name: 'Campinas, SP' })).toBeInTheDocument();
  expect(screen.getByText('2º de 3')).toBeInTheDocument();
  expect(within(screen.getByRole('list')).getAllByRole('listitem').map((l) => l.textContent!.match(/^\p{L}+/u)![0])).toEqual(['Agrícola', 'Pecuária', 'Urbano']);
  // The three add up to the total, in the same unit (the map's own legend is per day).
  const read = (s: string) => Number(s.replace(/[^\d,]/g, '').replace(',', '.'));
  const origins = within(screen.getByRole('list')).getAllByRole('listitem').map((l) => read(l.lastElementChild!.textContent!));
  expect(origins.reduce((a, b) => a + b, 0)).toBeCloseTo(read(screen.getByText(/^[\d,]+\smi$/).textContent!), 0);
  expect(screen.getByText('2,8 km')).toBeInTheDocument();
  expect(screen.getByText('nenhuma')).toBeInTheDocument();
  for (const [name, fn] of [['Comparar', on.onCompare], ['Criar projeto aqui', on.onProject], ['Ver perfil completo', on.onOpenProfile], ['Fechar', on.onClose]] as const) {
    fireEvent.click(screen.getByRole('button', { name }));
    expect(fn).toHaveBeenCalledTimes(1);
  }
  expect(await axe(container)).toHaveNoViolations();
});

it('keeps a served zero apart from no data, and does not say "sem dado" while the pipelines load', () => {
  const on = { onCompare: jest.fn(), onProject: jest.fn(), onOpenProfile: jest.fn(), onClose: jest.fn() };
  const { rerender } = render(<MunicipalityCard feature={zero} {...data} siting={null} sitingState="loading" {...on} />);
  expect(text(screen.getByTestId('municipality-card'))).toContain('Agrícola0Pecuária0Urbano0');
  expect(screen.queryByText('sem dado')).not.toBeInTheDocument();
  rerender(<MunicipalityCard feature={blank} {...data} {...on} />);
  expect(screen.getAllByText('sem dado')).toHaveLength(3);
});

describe('two side by side', () => {
  const on = { onFull: jest.fn(), onClose: jest.fn() };
  const row = (name: string) => within(screen.getByRole('row', { name: new RegExp(`^${name}`) })).getAllByRole('cell');

  it('writes both and marks the better one', async () => {
    const value = getMetricSpec('biomethane_m3').rawValue(jau.properties, { biomassType: 'total', selectedResidues: [], scenario: 'real' }).value!;
    render(<Millions of={value} />);
    const { container } = render(<CompareCard pair={[campinas, jau]} access="allowed" {...data} {...on} />);
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Campinas', 'Jaú']);
    expect(row('Total')[1].textContent).toBe(screen.getByTestId('expected').textContent);
    expect(row('Total').map((c) => c.classList.contains('font-semibold'))).toEqual([false, true]);
    expect(row('Posição').map((c) => c.textContent)).toEqual(['2º', '1º']);
    // Nearer is better.
    expect(row('Gasoduto').map((c) => c.classList.contains('font-semibold'))).toEqual([true, false]);
    // Equal: neither.
    expect(row('Pecuária').map((c) => c.classList.contains('font-semibold'))).toEqual([false, false]);
    fireEvent.click(screen.getByRole('button', { name: 'Comparação completa' }));
    expect(on.onFull).toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('asks for the second one', () => {
    render(<CompareCard pair={[campinas]} access="allowed" {...data} {...on} />);
    expect(screen.getByText('Clique em outro município para comparar com Campinas.')).toBeInTheDocument();
  });

  it('keeps the tool’s access rule', () => {
    const { rerender } = render(<CompareCard pair={[campinas, jau]} access="sign_in" {...data} {...on} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(decodeURIComponent(decodeURIComponent(screen.getByRole('link', { name: 'Entrar' }).getAttribute('href')!))).toContain('tool=compare&pair=3509502,3525300');
    rerender(<CompareCard pair={[campinas]} access="pending" {...data} {...on} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    rerender(<CompareCard pair={[campinas, jau]} access="loading" {...data} {...on} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('carregando');
  });
});
