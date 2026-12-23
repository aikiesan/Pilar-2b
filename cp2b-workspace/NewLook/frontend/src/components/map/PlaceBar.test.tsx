/** The header's one control for the place: the path and its menu, and the search beside them. */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import PlaceBar from './PlaceBar';
import type { PlacePickerProps } from './usePlacePicker';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
const mockNames = jest.fn();
jest.mock('./usePlaceNames', () => ({ usePlaceNames: (on: boolean, fallback: unknown) => mockNames(on, fallback) }));

const CITIES = [
  { code: '4113700', name: 'Londrina' }, { code: '4106902', name: 'Curitiba' }, { code: '3550308', name: 'São Paulo' },
  { code: '4302303', name: 'Bom Jesus' }, { code: '2201903', name: 'Bom Jesus' }, { code: '3509502', name: 'Campinas' },
];
const setup = (props: Partial<PlacePickerProps> = {}) => {
  const on = { onScope: jest.fn(), onMunicipality: jest.fn(), onClear: jest.fn() };
  const ui = (more: Partial<PlacePickerProps> = {}) => (
    <><PlaceBar scope="BR" picked={null} monitor fallback={[]} {...on} {...props} {...more} /><button type="button">Outro</button></>
  );
  const view = render(ui());
  return { ...view, ...on, again: (more: Partial<PlacePickerProps>) => view.rerender(ui(more)) };
};
const path = () => screen.getByRole('button', { name: /^Escolher o lugar no mapa/ });
const box = () => screen.getByRole('combobox');
const column = (name: string) => within(screen.getByRole('listbox', { name }));
const names = (name: string) => column(name).getAllByRole('option').map((o) => o.textContent);
const type = (value: string) => fireEvent.change(box(), { target: { value } });

beforeEach(() => mockNames.mockReturnValue({ list: CITIES, loading: false, failed: false }));

describe('PlaceBar: the path', () => {
  it.each([
    ['BR', null, 'Brasil'],
    ['sul', null, 'Brasil Sul'],
    ['41', null, 'Brasil Sul Paraná'],
    ['41', { code: '4113700', name: 'Londrina' }, 'Brasil Sul PR Londrina'],
    ['sul', { code: '4113700', name: 'Londrina' }, 'Brasil Sul Londrina, PR'],
    ['BR', { code: '4113700', name: 'Londrina' }, 'Brasil Londrina, PR'],
  ])('in %s with %j reads "%s"', (scope, picked, text) => {
    setup({ scope, picked });
    expect(path()).toHaveTextContent(new RegExp(`^${text.split(' ').join('\\s*')}$`));
  });
});

describe('PlaceBar: the menu', () => {
  it('opens on the path, with the 27 states by their letters while Brasil is chosen', () => {
    setup();
    expect(path()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(path());
    expect(path()).toHaveAttribute('aria-expanded', 'true');
    expect(names('Região')).toEqual(['Brasil inteiro5.571', 'Norte450', 'Nordeste1.794', 'Centro-Oeste468', 'Sudeste1.668', 'Sul1.191']);
    expect(column('Região').getByRole('option', { name: /Brasil inteiro/ })).toHaveAttribute('aria-selected', 'true');
    expect(column('Estado').getAllByRole('option')).toHaveLength(27);
    expect(column('Estado').getByRole('option', { name: /PR.*Paraná/ })).toBeInTheDocument();
    expect(screen.getByText('Escolha um estado para ver os municípios.')).toBeInTheDocument();
  });

  it('applies a choice at once and stays open, one level at a time', () => {
    const { onScope, again } = setup();
    fireEvent.click(path());
    fireEvent.click(column('Região').getByRole('option', { name: /^Sul/ }));
    expect(onScope).toHaveBeenLastCalledWith('sul');
    again({ scope: 'sul' });
    expect(names('Estado')).toEqual(['Toda a região1.191', 'Paraná399', 'Rio Grande do Sul497', 'Santa Catarina295']);
    fireEvent.click(column('Estado').getByRole('option', { name: /^Paraná/ }));
    expect(onScope).toHaveBeenLastCalledWith('41');
    again({ scope: '41' });
    expect(names('Município')).toEqual(['Estado inteiro399', 'Curitiba', 'Londrina']);
    fireEvent.click(column('Estado').getByRole('option', { name: /^Toda a região/ }));
    expect(onScope).toHaveBeenLastCalledWith('sul');
  });

  it('closes on a municipality', () => {
    const { onMunicipality } = setup({ scope: '41' });
    fireEvent.click(path());
    fireEvent.click(column('Município').getByRole('option', { name: 'Londrina' }));
    expect(onMunicipality).toHaveBeenCalledWith('4113700');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('gives the whole state back from a municipality', () => {
    const { onScope } = setup({ scope: '41', picked: { code: '4113700', name: 'Londrina' } });
    fireEvent.click(path());
    expect(column('Município').getByRole('option', { name: 'Londrina' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(column('Município').getByRole('option', { name: /^Estado inteiro/ }));
    expect(onScope).toHaveBeenCalledWith('41');
  });

  it('closes on "Ver no mapa", Escape, and a click or a Tab outside', () => {
    setup();
    const open = () => { fireEvent.click(path()); expect(screen.getAllByRole('listbox').length).toBeGreaterThan(1); };
    const closed = () => expect(screen.queryByRole('listbox', { name: 'Região' })).not.toBeInTheDocument();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Ver no mapa' }));
    closed();
    open();
    expect(fireEvent.keyDown(document.activeElement!, { key: 'Escape' })).toBe(false);
    closed();
    expect(path()).toHaveFocus();
    open();
    fireEvent.mouseDown(document.body);
    closed();
    open();
    act(() => screen.getByRole('button', { name: 'Outro' }).focus());
    closed();
  });

  it('marks São Paulo and Minas Gerais, and says what the mark and the numbers are', () => {
    setup();
    fireEvent.click(path());
    expect(column('Estado').getAllByRole('option', { name: /com potencial de biogás calculado/ }).map((o) => o.getAttribute('aria-label')?.slice(0, 2))).toEqual(['MG', 'SP']);
    expect(screen.getByText('Com potencial de biogás calculado. Os números contam municípios.')).toBeInTheDocument();
  });

  it('works with the arrows alone', () => {
    const { onScope } = setup({ scope: 'sul' });
    fireEvent.click(path());
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    expect(column('Região').getByRole('option', { name: /^Sul/ })).toHaveFocus();
    press('ArrowUp');
    expect(column('Região').getByRole('option', { name: /^Sudeste/ })).toHaveFocus();
    press('ArrowRight');
    expect(column('Estado').getByRole('option', { name: /^Toda a região/ })).toHaveFocus();
    press('ArrowDown');
    expect(document.activeElement).toHaveTextContent('Paraná');
    fireEvent.click(document.activeElement!);
    expect(onScope).toHaveBeenCalledWith('41');
    press('ArrowLeft');
    expect(column('Região').getByRole('option', { name: /^Sul/ })).toHaveFocus();
    press('End');
    press('Home');
    expect(column('Região').getByRole('option', { name: /^Brasil inteiro/ })).toHaveFocus();
    // One stop for Tab in each column.
    expect(column('Estado').getAllByRole('option').filter((o) => o.tabIndex === 0)).toHaveLength(1);
  });

  it('keeps the focus in the menu when the states change from letters to names', () => {
    const { again } = setup();
    fireEvent.click(path());
    const pr = column('Estado').getByRole('option', { name: /PR.*Paraná/ });
    pr.focus();
    fireEvent.click(pr);
    again({ scope: '41' });
    expect(column('Estado').getByRole('option', { name: /^Paraná/ })).toHaveFocus();
  });

  it('offers only São Paulo and Minas Gerais while the Monitor is off', () => {
    setup({ scope: '35', monitor: false });
    expect(path()).toHaveTextContent(/^São Paulo$/);
    fireEvent.click(path());
    expect(screen.queryByRole('listbox', { name: 'Região' })).not.toBeInTheDocument();
    expect(column('Estado').getAllByRole('option')).toHaveLength(2);
    type('parana');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('asks for the names of the municipalities only once the reader comes to it', () => {
    setup();
    expect(mockNames).toHaveBeenLastCalledWith(false, []);
    fireEvent.focus(box());
    expect(mockNames).toHaveBeenLastCalledWith(true, []);
  });
});

describe('PlaceBar: the search', () => {
  it('finds a state before the city of the same name, and Enter takes it', () => {
    const { onScope, onMunicipality } = setup();
    type('sao paulo');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['São PauloEstado', 'São PauloSão Paulo']);
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    expect(box()).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[0].id);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onScope).toHaveBeenCalledWith('35');
    expect(onMunicipality).not.toHaveBeenCalled();
    expect(box()).toHaveValue('');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('moves with the arrows, round from the last to the first', () => {
    const { onMunicipality } = setup();
    type('sao paulo');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onMunicipality).toHaveBeenCalledWith('3550308');
  });

  it('tells namesakes apart by their state', () => {
    setup();
    type('bom jesus');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Bom JesusPiauí', 'Bom JesusRio Grande do Sul']);
  });

  it('labels the country and the regions, and counts what it does not list', () => {
    mockNames.mockReturnValue({ list: Array.from({ length: 12 }, (_, i) => ({ code: `41000${10 + i}`, name: `Nova ${i}` })), loading: false, failed: false });
    setup();
    type('brasil');
    expect(screen.getByRole('option')).toHaveTextContent('BrasilPaís');
    type('nordeste');
    expect(screen.getByRole('option')).toHaveTextContent('NordesteRegião');
    type('nova');
    expect(screen.getAllByRole('option')).toHaveLength(9);
    expect(screen.getByText('Municípios, 9 de 12')).toBeInTheDocument();
  });

  it('gives the whole width to the one kind of place it found', () => {
    setup();
    type('londrina');
    expect(screen.getByText('Municípios')).toBeInTheDocument();
    expect(screen.queryByText('Brasil, regiões e estados')).not.toBeInTheDocument();
    type('nordeste');
    expect(screen.getByText('Brasil, regiões e estados')).toBeInTheDocument();
    expect(screen.queryByText('Municípios')).not.toBeInTheDocument();
    type('sao paulo');
    expect(screen.getByText('Brasil, regiões e estados')).toBeInTheDocument();
    expect(screen.getByText('Municípios')).toBeInTheDocument();
  });

  it('says when there is no such place, and when the municipalities are not in', () => {
    const { again } = setup();
    type('atlantida');
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum lugar com esse nome ou código');
    mockNames.mockReturnValue({ list: [], loading: true, failed: false });
    again({});
    expect(screen.getByRole('status')).toHaveTextContent('Carregando os municípios');
    mockNames.mockReturnValue({ list: [], loading: false, failed: true });
    again({});
    expect(screen.getByRole('status')).toHaveTextContent('A lista de municípios não carregou.');
  });

  it('on Escape clears the text, then the municipality, and keeps it from the map', () => {
    const { onClear } = setup({ scope: '41', picked: { code: '4113700', name: 'Londrina' } });
    type('cur');
    expect(fireEvent.keyDown(box(), { key: 'Escape' })).toBe(false);
    expect(box()).toHaveValue('');
    expect(onClear).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(onClear).toHaveBeenCalled();
  });

  it('has no accessibility fault, open or searching', async () => {
    const { container } = setup({ scope: '41' });
    fireEvent.click(path());
    expect(await axe(container)).toHaveNoViolations();
    type('par');
    expect(await axe(container)).toHaveNoViolations();
  });
});
