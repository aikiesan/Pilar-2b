/**
 * The Biomass Monitor bar, which replaced "Mapas temáticos": one compact pill
 * in the top row (desktop) or a collapsible ribbon (phones), opening the crop,
 * year and quantity, the fixed source, and the colour scale.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import BiomassMonitorBar, { type BiomassMonitorBarProps } from './BiomassMonitorBar';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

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
      variant="row"
      crops={crops}
      pick={{ crop: null, qty: 'area', year: null }}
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
  it('is one pill named Biomass Monitor while no crop is painted', () => {
    renderBar();
    expect(screen.getByRole('button', { name: /Biomass Monitor/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens a popover with the crop, quantity, fixed source and colour scale', () => {
    const { onOpen } = renderBar();
    fireEvent.click(screen.getByRole('button', { name: /Biomass Monitor/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Biomass Monitor/ }));
    fireEvent.change(screen.getByLabelText('Cultura'), { target: { value: 'sugarcane' } });
    expect(onChange).toHaveBeenCalledWith({ crop: 'sugarcane' });
  });

  it('names the painted view on the pill and clears it with ×', () => {
    const { onClear } = renderBar({ pick: { crop: 'sugarcane', qty: 'area', year: 2024 }, years: [2023, 2024] });
    expect(screen.getByRole('button', { name: /Cana-de-açúcar · Área · 2024/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao mapa de biogás' }));
    expect(onClear).toHaveBeenCalled();
  });

  it('offers no "nenhuma" and no × in Brasil, which always paints a crop', () => {
    renderBar({ allowNone: false, pick: { crop: 'sugarcane', qty: 'area', year: 2024 }, years: [2024] });
    expect(screen.queryByRole('button', { name: 'Voltar ao mapa de biogás' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cana-de-açúcar/ }));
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

  it('names the crop alone below xl and the whole view from xl up', () => {
    renderBar({ pick: { crop: 'sugarcane', qty: 'area', year: 2024 }, years: [2024] });
    const pill = screen.getByRole('button', { name: /Cana-de-açúcar · Área · 2024/ });
    expect(pill).toHaveAttribute('title', 'Cana-de-açúcar · Área · 2024');
    expect(within(pill).getByText('Cana-de-açúcar')).toHaveClass('xl:hidden');
    expect(within(pill).getByText('Cana-de-açúcar · Área · 2024')).toHaveClass('hidden xl:inline');
  });

  it('opens the popover rightwards from the pill, the first control of the row', () => {
    renderBar();
    fireEvent.click(screen.getByRole('button', { name: /Biomass Monitor/ }));
    expect(screen.getByRole('dialog')).toHaveClass('left-0 max-w-[calc(100vw-1rem)]');
    expect(screen.getByRole('dialog')).not.toHaveClass('md:right-0');
  });

  it('disables Resíduo for a crop without residue', () => {
    renderBar({ pick: { crop: 'sugarcane', qty: 'area', year: 2024 }, years: [2024] });
    fireEvent.click(screen.getByRole('button', { name: /Cana-de-açúcar/ }));
    // The Monitor's Segmented: a pressed-button group; a disabled option is aria-disabled.
    expect(screen.getByRole('button', { name: /Resíduo/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it('sets the colour scale from the popover', () => {
    renderBar();
    fireEvent.click(screen.getByRole('button', { name: /Biomass Monitor/ }));
    fireEvent.click(screen.getByRole('radio', { name: /Verdes/ }));
    expect(mockSetPalette).toHaveBeenCalledWith('greens');
  });

  it('collapses to its title on phones', () => {
    const onToggleCollapsed = jest.fn();
    renderBar({ variant: 'ribbon', collapsed: true, onToggleCollapsed });
    const toggle = screen.getByRole('button', { name: /Biomass Monitor/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(onToggleCollapsed).toHaveBeenCalled();
  });
});
