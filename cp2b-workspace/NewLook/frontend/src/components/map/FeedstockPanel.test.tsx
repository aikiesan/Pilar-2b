import { fireEvent, render, screen } from '@testing-library/react';
import type { FeedstockMapResponse } from '@/features/monitor/api/types';
import FeedstockPanel from './FeedstockPanel';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const data: FeedstockMapResponse = {
  variable: 'esgoto_coletado',
  source: 'snis',
  source_label: 'SNIS',
  year: 2022,
  years: [2021, 2022],
  level: 'municipality',
  unit: 'mil_m3',
  rule: 'as_reported',
  spatial_unit: 'municipality',
  preliminary: false,
  values: { '3550308': 900000, '3509502': 60000, '3548500': 0, '3516606': null },
  counts: { with_value: 2, total: 4 },
  breaks: null,
  classing: 'quantile',
  breaks_source: 'api_interim',
};
const units = new Map([
  ['3550308', { name: 'São Paulo', uf: 'SP' }],
  ['3509502', { name: 'Campinas', uf: 'SP' }],
  ['3548500', { name: 'Santos', uf: 'SP' }],
  ['3516606', { name: 'Gália', uf: 'SP' }],
]);

function renderPanel(code: string, onSelect = jest.fn()) {
  render(
    <FeedstockPanel
      variable="esgoto_coletado"
      data={data}
      area={{ code, name: units.get(code)?.name, uf: 'SP' }}
      unitsByCode={units}
      onSelect={onSelect}
      onClose={jest.fn()}
      embedded={{ headingId: 'h' }}
    />,
  );
  return onSelect;
}

describe('FeedstockPanel', () => {
  it('shows the value as served, with its unit, source and year, and the rank in the state', () => {
    const onSelect = renderPanel('3509502');
    expect(screen.getByRole('heading', { name: 'Campinas' })).toBeInTheDocument();
    expect(screen.getByText('60.000')).toBeInTheDocument();
    expect(screen.getByText('mil m³')).toBeInTheDocument();
    expect(screen.getByText('SNIS, 2022, como publicado')).toBeInTheDocument();
    // Neither a served zero nor a missing value ranks.
    expect(screen.getByText('2º de 2 municípios com valor em SP')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /São Paulo/ }));
    expect(onSelect).toHaveBeenCalledWith('3550308');
  });

  it('says "sem dado" for a municipality without an answer, never zero', () => {
    renderPanel('3516606');
    expect(screen.getByText(/Sem dado: o município não respondeu/)).toBeInTheDocument();
    expect(screen.getByText('2 municípios em SP têm valor; este não')).toBeInTheDocument();
  });

  it('shows a served zero as 0', () => {
    renderPanel('3548500');
    // The headline value only: a 0 has no row in the ranked list.
    expect(screen.getByText('0')).toHaveClass('text-[2.0625rem]');
    expect(screen.queryByText(/Sem dado/)).not.toBeInTheDocument();
    // It has a value, so it is not said to have none; it just has no rank.
    expect(screen.queryByText(/municípios (em SP têm|com) valor/)).not.toBeInTheDocument();
  });
});
