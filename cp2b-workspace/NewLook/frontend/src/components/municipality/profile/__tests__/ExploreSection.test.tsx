/**
 * "Explorar" (PR 4 design): one card per destination, each a link.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import ExploreSection from '../ExploreSection'

jest.mock('@/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

describe('ExploreSection', () => {
  it('draws each card as a link with its title', () => {
    render(
      <ExploreSection
        eyebrow="Explorar"
        heading="Continue por aqui"
        lede="Os mesmos dados, em mais profundidade."
        cards={[
          { key: 'map', href: '/map?m=3521705', title: 'Mapa interativo', body: 'Itaberá no WebGIS.', cta: 'Abrir o mapa' },
          { key: 'calculator', href: '/calculator', title: 'Calculadora', body: 'Simule uma usina.', cta: 'Simular' },
        ]}
      />,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Continue por aqui' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Mapa interativo/ })).toHaveAttribute('href', '/map?m=3521705')
    expect(screen.getByRole('link', { name: /Calculadora/ })).toHaveAttribute('href', '/calculator')
    expect(screen.getAllByRole('link')).toHaveLength(2)
  })
})
