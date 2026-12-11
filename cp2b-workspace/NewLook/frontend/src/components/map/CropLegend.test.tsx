/**
 * The Biomass Monitor's legend: MapLegend's card and rows, with the classes on
 * the national breaks the API served, then a source zero and "no value".
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { MapResponse } from '@/features/monitor/api/types';
import { NO_DATA_FILL, ZERO_FILL } from '@/lib/mapMetrics';
import CropLegend from './CropLegend';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const map = { unit: 'ha', values: {}, breaks: [1000, 5000, 20000, 80000] } as unknown as MapResponse;
const colors = ['#c1', '#c2', '#c3', '#c4', '#c5'];

describe('CropLegend', () => {
  it('names the painted view and the scope in the header', () => {
    render(<CropLegend map={map} colors={colors} title="Cana-de-açúcar · Área · 2024" scopeLabel="São Paulo" />);
    expect(screen.getByRole('heading', { name: /Cana-de-açúcar · Área · 2024/ })).toBeInTheDocument();
    expect(screen.getByText('São Paulo')).toBeInTheDocument();
  });

  it('lists the five classes on the served breaks, then zero and no value, in the ramp colours', () => {
    render(<CropLegend map={map} colors={colors} title="t" scopeLabel="Brasil" />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    const swatch = (i: number) => (rows[i].querySelector('[aria-hidden="true"]') as HTMLElement).getAttribute('data-color');
    expect([0, 1, 2, 3, 4].map(swatch)).toEqual(colors);
    // The class labels carry the break limits and the unit.
    expect(rows[0]).toHaveTextContent(/< ?1\s?mil ha/);
    expect(rows[4]).toHaveTextContent(/≥ ?80\s?mil ha/);
    expect(rows[5]).toHaveTextContent('Zero');
    // bbp drops all-zero rows, so the Monitor's own wording for a missing value is kept.
    expect(rows[6]).toHaveTextContent(/não informado/i);
  });

  it('paints zero and no value off the ramp', () => {
    render(<CropLegend map={map} colors={colors} title="t" scopeLabel="Brasil" />);
    const rows = screen.getAllByRole('listitem');
    const color = (i: number) => (rows[i].querySelector('[aria-hidden="true"]') as HTMLElement).getAttribute('data-color');
    expect(color(5)).toBe(ZERO_FILL);
    expect(color(6)).toBe(NO_DATA_FILL);
    expect(color(0)).toBe('#c1');
  });

  it('folds like MapLegend', () => {
    render(<CropLegend map={map} colors={colors} title="t" scopeLabel="Brasil" />);
    fireEvent.click(screen.getByRole('button', { name: 'Recolher legenda' }));
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});
