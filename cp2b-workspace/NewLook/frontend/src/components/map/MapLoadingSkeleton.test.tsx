import { render, screen } from '@testing-library/react';
import MapLoadingSkeleton from './MapLoadingSkeleton';

it('draws on the theme paper, not on a fixed light colour', () => {
  // The text turns light in the dark theme: on a fixed light background it read at 1.11:1.
  render(<MapLoadingSkeleton />);
  const screenBox = screen.getByRole('status');
  expect(screenBox).toHaveClass('bg-paper');
  expect(screenBox.className).not.toMatch(/\bbg-(white|gray-\d+)\b/);
});
