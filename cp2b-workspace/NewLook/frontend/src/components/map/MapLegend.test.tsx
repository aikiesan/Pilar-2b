/** The painted scale: per day as the metric is, or per year beside the ranking's yearly figures. */
import { render, screen } from '@testing-library/react';
import MapLegend from './MapLegend';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const breaks = [100, 200, 300, 400, 500, 600, 1000];
it('says the same limits per year', () => {
  const { unmount } = render(<MapLegend displayMetric="biomethane_m3" scaleBreaks={breaks} scenario="real" />);
  expect(screen.getByText('Biometano (Nm³/dia)')).toBeInTheDocument();
  expect(screen.getByText('< 100')).toBeInTheDocument();
  unmount();
  render(<MapLegend displayMetric="biomethane_m3" scaleBreaks={breaks} scenario="real" perYear />);
  expect(screen.getByText('Biometano (m³/ano)')).toBeInTheDocument();
  expect(screen.getByText(/^> 365\smil$/)).toBeInTheDocument();
});

it('says Real and Ideal are for São Paulo only where another state is painted', () => {
  const note = /disponíveis apenas para São Paulo/;
  const { rerender } = render(<MapLegend displayMetric="biomethane_m3" scenario="real" />);
  expect(screen.queryByText(note)).not.toBeInTheDocument();
  rerender(<MapLegend displayMetric="biomethane_m3" scenario="real" betaScope />);
  expect(screen.getByText(note)).toBeInTheDocument();
  rerender(<MapLegend displayMetric="biomethane_m3" scenario="real" showNationalBeta />);
  expect(screen.getByText(note)).toBeInTheDocument();
});

it('shows only "Sem dados" where nothing has a value, and keeps the classes when only the limits are missing', () => {
  const rows = () => screen.getAllByRole('listitem').map((r) => r.textContent);
  const { rerender } = render(<MapLegend displayMetric="biomethane_m3" scenario="real" betaScope empty />);
  expect(rows()).toEqual(['Sem dados']);
  rerender(<MapLegend displayMetric="biomethane_m3" scenario="real" betaScope />);
  expect(rows()).toHaveLength(10);
});
