/**
 * The Biomass Monitor on phones: a ribbon over the map that folds to its title,
 * with a pill opening the crop, year and quantity, the fixed source, and the
 * colour scale. The docked panel has the same controls (MonitorPanel.test).
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import BiomassMonitorBar, { type BiomassMonitorBarProps } from './BiomassMonitorBar';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/navigation', () => ({ Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a> }));

const mockSetPalette = jest.fn();
jest.mock('@/hooks/useMapPalette', () => ({ useMapPalette: () => ['ylgnbu', mockSetPalette] }));

const crops = [
  { code: 'sugarcane', has_residue: false },
  { code: 'soybean', has_residue: true },
];

function renderBar(props: Partial<BiomassMonitorBarProps> = {}) {
  const handlers = { onOpen: jest.fn(), onChange: jest.fn(), onClear: jest.fn() };
  render(
    <BiomassMonitorBar
      crops={crops}
      pick={{ crop: null, qty: 'area', year: null, source: 'pam' }}
      years={[]}
      preliminaryYears={[]}
      allowNone
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe('BiomassMonitorBar', () => {
  it('offers the source of the area and the way to the Monitor page, where the crop has them', () => {
    const { onChange } = renderBar({ pick: { crop: 'sugarcane', qty: 'area', year: 2024, source: 'ratio' }, years: [2024], hasSatellite: true, monitorHref: '/monitor?crop=sugarcane' });
    fireEvent.click(screen.getByRole('button', { name: /Monitor/ }));
    expect(screen.getByText('MapBiomas e PAM (IBGE)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Satélite'));
    expect(onChange).toHaveBeenCalledWith({ source: 'mapbiomas' });
    expect(screen.getByRole('link', { name: 'Abrir no Monitor de Biomassa' })).toHaveAttribute('href', '/monitor?crop=sugarcane');
  });

  it('is one pill named Biomass Monitor while no crop is painted', () => {
    renderBar();
    expect(screen.getByRole('button', { name: 'Biomass Monitor' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens a popover with the crop, quantity, fixed source and colour scale', () => {
    const { onOpen } = renderBar();
    fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
    expect(onOpen).toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Biomass Monitor' });
    const crop = within(dialog).getByLabelText('Cultura') as HTMLSelectElement;
    // SP and MG can go back to the biogas map: "nenhuma cultura" is an option there.
    expect(within(crop).getByRole('option', { name: /Nenhuma/ })).toBeInTheDocument();
    expect(within(crop).getByRole('option', { name: 'Cana-de-açúcar' })).toBeInTheDocument();
    expect(within(dialog).getByText('PAM (IBGE)')).toBeInTheDocument();
    expect(within(dialog).getByRole('radiogroup')).toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: 'Quantidade' })).toBeInTheDocument();
  });

  it('paints a crop on pick', () => {
    const { onChange } = renderBar();
    fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
    fireEvent.change(screen.getByLabelText('Cultura'), { target: { value: 'sugarcane' } });
    expect(onChange).toHaveBeenCalledWith({ crop: 'sugarcane' });
  });

  it('keeps the tool\'s name on the pill, with the painted view in its title, and clears it with ×', () => {
    const { onClear } = renderBar({ pick: { crop: 'sugarcane', qty: 'area', year: 2024, source: 'pam' }, years: [2023, 2024] });
    const pill = screen.getByRole('button', { name: 'Biomass Monitor' });
    expect(pill).toHaveTextContent(/^Biomass Monitor$/);
    expect(pill).toHaveAttribute('title', 'Cana-de-açúcar · Área · 2024');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao mapa de biogás' }));
    expect(onClear).toHaveBeenCalled();
  });

  it('offers no "nenhuma" and no × in Brasil, which always paints a crop', () => {
    renderBar({ allowNone: false, pick: { crop: 'sugarcane', qty: 'area', year: 2024, source: 'pam' }, years: [2024] });
    expect(screen.queryByRole('button', { name: 'Voltar ao mapa de biogás' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
    const crop = screen.getByLabelText('Cultura');
    expect(within(crop).queryByRole('option', { name: /Nenhuma/ })).not.toBeInTheDocument();
  });

  it('keeps only the colour scale while the Monitor is off, with no request', () => {
    const { onOpen } = renderBar({ monitor: false, crops: [] });
    fireEvent.click(screen.getByRole('button', { name: /Escala de cores/ }));
    expect(onOpen).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Escala de cores' });
    expect(within(dialog).getByRole('radiogroup')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Cultura')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('PAM (IBGE)')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar ao mapa de biogás' })).not.toBeInTheDocument();
  });

  it('opens the popover rightwards from the pill, which sits at the screen’s edge', () => {
    renderBar();
    fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
    expect(screen.getByRole('dialog')).toHaveClass('left-0 max-w-[calc(100vw-1rem)]');
    expect(screen.getByRole('dialog')).not.toHaveClass('md:right-0');
  });

  it('disables Resíduo for a crop without residue', () => {
    renderBar({ pick: { crop: 'sugarcane', qty: 'area', year: 2024, source: 'pam' }, years: [2024] });
    fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
    // The Monitor's Segmented: a pressed-button group; a disabled option is aria-disabled.
    expect(screen.getByRole('button', { name: /Resíduo/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it('sets the colour scale from the popover', () => {
    renderBar();
    fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
    fireEvent.click(screen.getByRole('radio', { name: /Verdes/ }));
    expect(mockSetPalette).toHaveBeenCalledWith('greens');
  });

  it('is the pill alone: no loose arrow beside it', () => {
    renderBar();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Biomass Monitor']);
  });

  it('has the total and the map of what changed, whose years are fixed', () => {
    const onChangeMode = jest.fn();
    const info = { total: { value: 5_400_000, since: -0.022, sinceYear: 2014, share: 0.538, reported: null }, unit: 'hectares', year: 2024, bars: [], span: [2014, 2024], loading: false };
    const time = { info, change: false, onChangeMode } as unknown as BiomassMonitorBarProps['time'];
    const props = { pick: { crop: 'sugarcane', qty: 'area' as const, year: 2024, source: 'pam' as const }, years: [2023, 2024] };
    renderBar({ ...props, time });
    fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
    expect(screen.getByTestId('monitor-total')).toHaveTextContent('desde 2014');
    fireEvent.click(screen.getByRole('button', { name: 'Mudança' }));
    expect(onChangeMode).toHaveBeenCalledWith(true);
  });

  it.each([[true, 1], [false, 0]])('says when the years may only reflect who answered: %s', (partial, times) => {
    const time = { info: { total: null, year: 2022, unit: 'mil_m3', span: null, partial }, change: false, onChangeMode: jest.fn() } as unknown as BiomassMonitorBarProps['time'];
    renderBar({ pick: { crop: 'sugarcane', qty: 'area', year: 2024, source: 'pam' }, years: [2023, 2024], time });
    fireEvent.click(screen.getByRole('button', { name: 'Biomass Monitor' }));
    expect(screen.queryAllByText('Pode refletir só quais cidades informaram.')).toHaveLength(times as number);
  });
});
