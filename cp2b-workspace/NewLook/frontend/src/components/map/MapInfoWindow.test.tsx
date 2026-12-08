/**
 * The place window: the picked municipality's data, minimised to a strip that
 * brings it back. The map decides when it exists (only while a pick stands).
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import MapInfoWindow from './MapInfoWindow';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

describe('MapInfoWindow', () => {
  it('shows the profile it is given, in a labelled window', async () => {
    const { container } = render(
      <MapInfoWindow folded={false} onFoldedChange={() => {}} municipality={<h2>Campinas</h2>} />,
    );
    expect(screen.getByRole('region', { name: 'Informações do lugar' })).toContainElement(screen.getByRole('heading', { name: 'Campinas' }));
    expect(await axe(container)).toHaveNoViolations();
  });

  it('minimised, is a strip whose one button brings the window back', async () => {
    const onFoldedChange = jest.fn();
    const { container } = render(<MapInfoWindow folded onFoldedChange={onFoldedChange} municipality={<h2>Campinas</h2>} />);
    expect(screen.queryByRole('heading', { name: 'Campinas' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir a janela do lugar' }));
    expect(onFoldedChange).toHaveBeenCalledWith(false);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says what to do when the profile is not there yet', () => {
    render(<MapInfoWindow folded={false} onFoldedChange={() => {}} municipality={null} />);
    expect(screen.getByText(/Escolha um município no mapa/)).toBeInTheDocument();
  });
});
