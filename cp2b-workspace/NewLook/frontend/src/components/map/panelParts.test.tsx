/** What the panel's tabs are made of: bordered choices, switches and the small note that opens beside it. */
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { ChoiceButtons, InfoNote, RadioRows, Section, SwitchRow } from './panelParts';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

describe('Section', () => {
  it('has a heading and says a detail beside it', () => {
    render(<Section title="Escala de cores" aside="Verdes"><p>corpo</p></Section>);
    expect(screen.getByRole('heading', { level: 3, name: 'Escala de cores' })).toBeInTheDocument();
    expect(screen.getByText('Verdes')).toBeInTheDocument();
  });
});

describe('ChoiceButtons', () => {
  it('marks the chosen button, passes the pick on, and says why a choice is off', () => {
    const onChange = jest.fn();
    render(
      <ChoiceButtons
        label="Mostrar"
        value="area"
        onChange={onChange}
        options={[{ value: 'area', label: 'Área' }, { value: 'production', label: 'Produção' }, { value: 'residue', label: 'Resíduo', off: 'Sem resíduo nesta versão' }]}
      />,
    );
    expect(screen.getByRole('group', { name: 'Mostrar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Área' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Produção' }));
    expect(onChange).toHaveBeenCalledWith('production');
    const off = screen.getByRole('button', { name: 'Resíduo' });
    expect(off).toHaveAccessibleDescription('Sem resíduo nesta versão');
    fireEvent.click(off);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('RadioRows', () => {
  const options = [
    { value: 'a', label: 'Cana-de-açúcar' },
    { value: 'b', label: 'Camarão', off: 'não há em MG' },
    { value: 'c', label: 'Soja' },
  ];
  function Host() {
    const [value, setValue] = useState<string | null>('a');
    return <RadioRows label="Agricultura" value={value} onChange={setValue} options={options} />;
  }

  it('keeps an option without data in sight, off, with the reason', async () => {
    const { container } = render(<Host />);
    const off = screen.getByRole('radio', { name: 'Camarão' });
    expect(off).toHaveAttribute('aria-disabled', 'true');
    expect(off).toHaveAccessibleDescription('não há em MG');
    fireEvent.click(off);
    expect(screen.getByRole('radio', { name: 'Cana-de-açúcar' })).toBeChecked();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('moves with the arrows, past the ones that are off', () => {
    render(<Host />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Cana-de-açúcar' }), { key: 'ArrowDown' });
    expect(screen.getByRole('radio', { name: 'Soja' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Soja' })).toHaveFocus();
  });

  it('can be reached with Tab when nothing is chosen yet', () => {
    render(<RadioRows label="Agricultura" value={null} onChange={() => {}} options={options} />);
    expect(screen.getByRole('radio', { name: 'Cana-de-açúcar' })).toHaveAttribute('tabindex', '0');
  });
});

describe('SwitchRow', () => {
  it('is a switch named after its label, its count said apart', () => {
    const onToggle = jest.fn();
    render(<SwitchRow label="Usinas de biogás" on={false} onToggle={onToggle} count="51" />);
    const box = screen.getByRole('switch', { name: 'Usinas de biogás' });
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription('51');
    fireEvent.click(box);
    expect(onToggle).toHaveBeenCalled();
  });
});

describe('InfoNote', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Sobre: Frigoríficos' }));
  const note = () => screen.queryByRole('dialog', { name: 'Frigoríficos' });
  const setup = () => render(<div><InfoNote title="Frigoríficos" label="Sobre: Frigoríficos"><p>Onde o resíduo animal se concentra</p></InfoNote><button type="button">fora</button></div>);

  it('opens a note and closes it with Escape, giving the focus back', () => {
    setup();
    expect(note()).not.toBeInTheDocument();
    open();
    expect(note()).toHaveTextContent('Onde o resíduo animal se concentra');
    expect(note()).toHaveFocus();
    // The map's own Escape (clear the pick) must not run as well.
    const escape = fireEvent.keyDown(note() as HTMLElement, { key: 'Escape' });
    expect(escape).toBe(false);
    expect(note()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sobre: Frigoríficos' })).toHaveFocus();
  });

  it('closes on a press outside and on a second click', () => {
    setup();
    open();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'fora' }));
    expect(note()).not.toBeInTheDocument();
    open();
    open();
    expect(note()).not.toBeInTheDocument();
  });
});
