/** What a place without a biogas calculation says in the tabs that need one. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import NotCalculated from './NotCalculated';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

describe('NotCalculated', () => {
  it('says the state’s calculation is in development, with a way to the Monitor', () => {
    const onMonitor = jest.fn();
    render(<NotCalculated scope="41" onMonitor={onMonitor} />);
    expect(screen.getByText('Cálculo em desenvolvimento para este estado.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir o Monitor' }));
    expect(onMonitor).toHaveBeenCalled();
  });

  it('says it of a region’s states', () => {
    render(<NotCalculated scope="nordeste" onMonitor={jest.fn()} />);
    expect(screen.getByText('Cálculo em desenvolvimento para os estados desta região.')).toBeInTheDocument();
  });

  it('names the states of the region that have it', () => {
    render(<NotCalculated scope="sudeste" onMonitor={jest.fn()} />);
    expect(screen.getByText(/^Calculado para Minas Gerais(,| e) São Paulo\. Cálculo em desenvolvimento para os outros estados desta região\./)).toBeInTheDocument();
  });
});
