/**
 * The Biomass Monitor's legend: MapLegend's card and rows, with the classes on
 * the national breaks the API served, then a source zero and "no value".
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { MapResponse } from '@/features/monitor/api/types';
import { CLASS_COLOR } from '@/features/monitor/lib/classes';
import { NO_DATA_FILL, ZERO_FILL } from '@/lib/mapMetrics';
import CropLegend from './CropLegend';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const map = { unit: 'ha', values: { a: 1200 }, breaks: [1000, 5000, 20000, 80000] } as unknown as MapResponse;
const colors = ['#c1', '#c2', '#c3', '#c4', '#c5'];

describe('CropLegend', () => {
  it('names the painted view and the scope in the header', () => {
    render(<CropLegend map={map} colors={colors} title="Cana-de-açúcar · Área · 2024" scopeLabel="São Paulo" />);
    expect(screen.getByRole('heading', { name: /Cana-de-açúcar · Área · 2024/ })).toBeInTheDocument();
    expect(screen.getByText('São Paulo')).toBeInTheDocument();
  });

  const swatch = (row: HTMLElement) => (row.querySelector('[aria-hidden="true"]') as HTMLElement).getAttribute('data-color');

  it('lists the five classes on the served breaks, highest first, then one row for zero or not reported', () => {
    render(<CropLegend map={map} colors={colors} title="t" scopeLabel="Brasil" />);
    const rows = screen.getAllByRole('listitem');
    expect(rows.map(swatch)).toEqual([...colors].reverse().concat(NO_DATA_FILL));
    expect(rows[0]).toHaveTextContent(/≥ ?80\s?mil ha/);
    expect(rows[4]).toHaveTextContent(/< ?1\s?mil ha/);
    expect(rows[5]).toHaveTextContent('zero ou não informado');
  });

  it('keeps zero and no data apart where the source serves its zeros', () => {
    render(<CropLegend map={{ ...map, variable: 'bovino' }} colors={colors} title="t" scopeLabel="Brasil" noValueLabel="Sem dado" />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    expect(rows.slice(5).map(swatch)).toEqual([ZERO_FILL, NO_DATA_FILL]);
    expect(rows[5]).toHaveTextContent('Zero');
    expect(rows[6]).toHaveTextContent('Sem dado');
  });

  it('says why there is one colour where the place has too few values to class', () => {
    render(<CropLegend map={{ ...map, values: { a: 5, b: 9 }, breaks: null }} colors={colors} title="t" scopeLabel="Distrito Federal" />);
    const rows = screen.getAllByRole('listitem');
    expect(rows.map(swatch)).toEqual(['#c3', NO_DATA_FILL]);
    expect(rows[0]).toHaveTextContent('com valor');
    expect(screen.getByText('Poucos municípios para dividir em faixas.')).toBeInTheDocument();
  });

  it('keys a ratio on its own two-way colours, lowest first, with what 1 means', () => {
    render(<CropLegend map={{ unit: '1', values: { a: 0.9, b: null }, breaks: [0.5, 0.8, 1.25, 2] }} colors={colors} title="t" scopeLabel="Brasil" />);
    const rows = screen.getAllByRole('listitem');
    expect(rows.map(swatch)).toEqual([CLASS_COLOR.d1, CLASS_COLOR.d2, CLASS_COLOR.d3, CLASS_COLOR.d4, CLASS_COLOR.d5, NO_DATA_FILL]);
    expect(rows[0]).toHaveTextContent('abaixo de 0,5');
    expect(rows[2]).toHaveTextContent('0,8 a 1,25');
    expect(rows[5]).toHaveTextContent('sem razão');
    expect(screen.getByText('Abaixo de 1, o satélite contou menos área que o IBGE.')).toBeInTheDocument();
  });

  it('folds like MapLegend', () => {
    render(<CropLegend map={map} colors={colors} title="t" scopeLabel="Brasil" />);
    fireEvent.click(screen.getByRole('button', { name: 'Recolher legenda' }));
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});
