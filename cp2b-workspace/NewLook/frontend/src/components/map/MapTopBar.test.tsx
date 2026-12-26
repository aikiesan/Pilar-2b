/** The scope and the search, together in the site header on /map. */
import { render, screen } from '@testing-library/react';
import MapTopBar from './MapTopBar';
import { MAP_BAR_SLOT_ID } from '@/components/layout/mapBarSlot';

describe('MapTopBar', () => {
  it('draws into the header’s slot', () => {
    render(<><header><div id={MAP_BAR_SLOT_ID} /></header><main><MapTopBar><p>busca</p></MapTopBar></main></>);
    expect(screen.getByRole('banner')).toHaveTextContent('busca');
    expect(screen.getByRole('main')).toBeEmptyDOMElement();
  });

  it('stays over the map where the page has no slot, so the search is never lost', () => {
    render(<main><MapTopBar><p>busca</p></MapTopBar></main>);
    expect(screen.getByRole('main')).toHaveTextContent('busca');
  });
});
