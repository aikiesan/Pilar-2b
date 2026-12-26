/** The one place for the map's legends from md up: a small box at the map's bottom left. */
import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import MapLegendDock from './MapLegendDock';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));
jest.mock('@/hooks/useDataSources', () => ({
  useDataSources: () => null,
  useDescribeSource: () => () => '',
}));

describe('MapLegendDock', () => {
  it('names the source under the legend, once, and is the tour’s legend stop', () => {
    render(<MapLegendDock open onOpenChange={() => {}} source="PAM (IBGE)"><p>classes</p></MapLegendDock>);
    expect(screen.getByText('classes').closest('[data-tour="map-legend"]')).not.toBeNull();
    expect(screen.getByText(/Fonte/)).toHaveTextContent('Fonte: PAM (IBGE)');
  });

  it('is a box over the map whatever the panel does, and minimises to a button that brings it back', async () => {
    const onOpenChange = jest.fn();
    const { container, rerender } = render(<MapLegendDock open onOpenChange={onOpenChange}><p>classes</p></MapLegendDock>);
    expect(screen.getByTestId('map-legend-box')).toHaveTextContent('classes');
    fireEvent.click(screen.getByRole('button', { name: 'Recolher legenda' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    rerender(<MapLegendDock open={false} onOpenChange={onOpenChange}><p>classes</p></MapLegendDock>);
    expect(screen.queryByText('classes')).not.toBeInTheDocument();
    const show = screen.getByRole('button', { name: 'Expandir legenda' });
    expect(show).toHaveTextContent('Legenda');
    expect(show.closest('[data-tour="map-legend"]')).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(show);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });
});
