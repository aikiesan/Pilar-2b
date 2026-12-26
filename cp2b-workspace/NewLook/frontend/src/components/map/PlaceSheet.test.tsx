/** The place on phones: one button over the map, and a full-height sheet with the three steps. */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import PlaceSheet from './PlaceSheet';
import type { PlacePickerProps } from './usePlacePicker';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('./usePlaceNames', () => ({
  usePlaceNames: () => ({ list: [{ code: '2927408', name: 'Salvador' }, { code: '2408508', name: 'Paraná' }], loading: false, failed: false }),
}));

const setup = (props: Partial<PlacePickerProps> = {}) => {
  const on = { onScope: jest.fn(), onMunicipality: jest.fn(), onClear: jest.fn() };
  const ui = (more: Partial<PlacePickerProps> = {}) => <PlaceSheet scope="BR" picked={null} monitor fallback={[]} {...on} {...props} {...more} />;
  const view = render(ui());
  return { ...view, ...on, again: (more: Partial<PlacePickerProps>) => view.rerender(ui(more)) };
};
const open = () => fireEvent.click(screen.getByRole('button', { name: /^Escolher o lugar no mapa/ }));
const sheet = () => within(screen.getByRole('dialog', { name: 'Lugar do mapa' }));
const tab = (name: string) => sheet().getByRole('tab', { name });

describe('PlaceSheet', () => {
  it('names the place on its button', () => {
    const { again } = setup({ scope: 'nordeste' });
    expect(screen.getByRole('button', { name: /^Escolher o lugar/ })).toHaveTextContent('Nordeste');
    again({ scope: '29', picked: { code: '2927408', name: 'Salvador' } });
    expect(screen.getByRole('button', { name: /^Escolher o lugar/ })).toHaveTextContent('Salvador, BA');
  });

  it('goes region, state, municipality, one step after the other', () => {
    const { onScope, onMunicipality, again } = setup();
    open();
    expect(tab('Região')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(sheet().getByRole('option', { name: /^Nordeste/ }));
    expect(onScope).toHaveBeenLastCalledWith('nordeste');
    again({ scope: 'nordeste' });
    expect(tab('Estado')).toHaveAttribute('aria-selected', 'true');
    expect(sheet().getByRole('option', { name: /^Toda a região Nordeste/ })).toHaveTextContent('1.794');
    fireEvent.click(sheet().getByRole('option', { name: /^Bahia/ }));
    expect(onScope).toHaveBeenLastCalledWith('29');
    again({ scope: '29' });
    expect(tab('Município')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(sheet().getByRole('option', { name: 'Salvador' }));
    expect(onMunicipality).toHaveBeenCalledWith('2927408');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the focus in the sheet when a choice brings the next step', () => {
    const { again } = setup();
    open();
    const choose = (name: RegExp, scope: string) => {
      const option = sheet().getByRole('option', { name });
      option.focus();
      fireEvent.click(option);
      again({ scope });
    };
    choose(/^Nordeste/, 'nordeste');
    expect(tab('Estado')).toHaveFocus();
    choose(/^Bahia/, '29');
    expect(tab('Município')).toHaveFocus();
  });

  it('lists every state by name in Brasil, and asks for a state before the municipalities', () => {
    setup();
    open();
    fireEvent.click(tab('Estado'));
    expect(sheet().getAllByRole('option')).toHaveLength(27);
    fireEvent.click(tab('Município'));
    expect(sheet().getByText('Escolha um estado para ver os municípios.')).toBeInTheDocument();
  });

  it('shows the place on the map from the button at the foot', () => {
    setup({ scope: 'nordeste' });
    open();
    fireEvent.click(sheet().getByRole('button', { name: 'Ver o Nordeste no mapa' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([['29', 'Ver a Bahia no mapa'], ['41', 'Ver o Paraná no mapa'], ['35', 'Ver São Paulo no mapa'], ['BR', 'Ver o Brasil no mapa']])('names %s as it is said', (scope, label) => {
    setup({ scope });
    open();
    expect(sheet().getByRole('button', { name: label })).toBeInTheDocument();
  });

  it('searches, and takes the reader there', () => {
    const { onScope } = setup();
    open();
    fireEvent.change(sheet().getByRole('combobox'), { target: { value: 'parana' } });
    expect(sheet().getAllByRole('option').map((o) => o.textContent)).toEqual(['ParanáEstado', 'Paraná, RN']);
    fireEvent.click(sheet().getAllByRole('option')[0]);
    expect(onScope).toHaveBeenCalledWith('41');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes with its button and Escape, and gives the focus back', () => {
    setup();
    const button = screen.getByRole('button', { name: /^Escolher o lugar/ });
    button.focus();
    open();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    open();
    fireEvent.click(sheet().getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('has no accessibility fault', async () => {
    setup({ scope: 'nordeste' });
    open();
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
