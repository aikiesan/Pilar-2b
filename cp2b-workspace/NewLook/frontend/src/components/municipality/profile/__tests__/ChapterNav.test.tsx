/**
 * The chapter bar under the hero: one link per chapter the page actually has.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import ChapterNav from '../ChapterNav'

describe('ChapterNav', () => {
  it('links only the chapters it is given, in order', () => {
    render(
      <ChapterNav
        label="Nesta página"
        items={[
          { id: 'onde-fica', label: 'Onde fica' },
          { id: 'pessoas', label: 'Quem vive' },
          { id: 'energia', label: 'Energia' },
        ]}
      />,
    )
    const nav = screen.getByRole('navigation', { name: 'Nesta página' })
    const links = Array.from(nav.querySelectorAll('a'))
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#onde-fica', '#pessoas', '#energia'])
    expect(screen.queryByRole('link', { name: 'A terra' })).toBeNull()
  })

  it('renders nothing with a single chapter', () => {
    const { container } = render(<ChapterNav label="Nesta página" items={[{ id: 'onde-fica', label: 'Onde fica' }]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
