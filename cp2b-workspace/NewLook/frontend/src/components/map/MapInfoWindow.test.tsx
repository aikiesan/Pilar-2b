/**
 * The place window: the picked place's full profile, in the result slot. The map
 * decides when it exists (while a pick stands and the reader asked for it).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import MapInfoWindow from './MapInfoWindow';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

describe('MapInfoWindow', () => {
  it('shows the profile it is given, in a labelled window', async () => {
    const { container } = render(
      <MapInfoWindow><h2>Campinas</h2></MapInfoWindow>,
    );
    expect(screen.getByRole('region', { name: 'Informações do lugar' })).toContainElement(screen.getByRole('heading', { name: 'Campinas' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
