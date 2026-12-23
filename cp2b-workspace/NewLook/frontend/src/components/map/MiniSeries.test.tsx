/** The card's small series: served values only, no line across a missing year. */
import { render, screen } from '@testing-library/react';
import MiniSeries from './MiniSeries';

const point = (year: number, value: number | null) => ({ year, value });

describe('MiniSeries', () => {
  it('draws the years it has, names itself and labels the first and last', () => {
    render(<MiniSeries label="Área, 2008 a 2011" points={[point(2008, 1), point(2009, 2), point(2010, 2), point(2011, 3)]} />);
    expect(screen.getByRole('img', { name: 'Área, 2008 a 2011' })).toBeInTheDocument();
    expect(screen.getByText('2008')).toBeInTheDocument();
    expect(screen.getByText('2011')).toBeInTheDocument();
  });

  it('breaks the line at a year without a value', () => {
    const { container } = render(<MiniSeries label="x" points={[point(2008, 1), point(2009, 2), point(2010, null), point(2011, 3), point(2012, 3)]} />);
    expect(container.querySelector('[data-line]')!.getAttribute('d')!.match(/M/g)).toHaveLength(2);
  });

  it('draws nothing with fewer than two values', () => {
    const { container } = render(<MiniSeries label="x" points={[point(2008, null), point(2009, 2)]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
