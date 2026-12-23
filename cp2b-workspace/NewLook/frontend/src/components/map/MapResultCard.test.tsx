/** The short result card: name, one figure, its rank and one link; the phone sheet adds a second figure. */
import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import MapResultCard from './MapResultCard';

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'));

const props = {
  title: 'Sinop, MT',
  context: '1º de 141 municípios com valor em MT',
  figures: [
    { label: 'Área em 2024', value: '4,7 mi', unit: 'ha' },
    { label: 'Produção em 2024', value: null },
  ],
  onOpenProfile: jest.fn(),
  onClose: jest.fn(),
};

describe('MapResultCard', () => {
  it('names the place in a heading that can take the focus', async () => {
    const { container } = render(<MapResultCard {...props} />);
    const heading = screen.getByRole('heading', { name: 'Sinop, MT' });
    expect(heading).toHaveAttribute('id', 'map-profile-title');
    heading.focus();
    expect(heading).toHaveFocus();
    expect(screen.getByText('4,7 mi')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('keeps to one figure over the map, and shows both on the phone sheet', () => {
    const { rerender } = render(<MapResultCard {...props} chart={<svg data-testid="series" />} />);
    expect(screen.queryByText('Produção em 2024')).not.toBeInTheDocument();
    expect(screen.queryByTestId('series')).not.toBeInTheDocument();
    rerender(<MapResultCard {...props} chart={<svg data-testid="series" />} sheet />);
    expect(screen.getByText('Produção em 2024').nextSibling).toHaveTextContent('sem dado');
    expect(screen.getByTestId('series')).toBeInTheDocument();
  });

  it('writes the rank short beside the link, and reads it out whole', () => {
    render(<MapResultCard {...props} rank="1º de 141" />);
    expect(screen.getByText('1º de 141')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText(props.context)).toHaveClass('sr-only');
  });

  it('opens the full profile and closes', () => {
    render(<MapResultCard {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver perfil completo' }));
    expect(props.onOpenProfile).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(props.onClose).toHaveBeenCalled();
  });
});
