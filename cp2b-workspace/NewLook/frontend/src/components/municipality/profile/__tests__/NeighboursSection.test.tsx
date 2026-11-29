/**
 * "Vizinhos" (PR 4 design): each neighbour's bar links to its profile, the
 * municipality itself is highlighted without a link, and the share and
 * citation cards sit beside them.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import NeighboursSection from '../NeighboursSection'

jest.mock('@/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const rows = [
  { ibge: '3522406', name: 'Itapeva', href: '/municipalities/itapeva-sp', n4: 26.7e6, valueLabel: '26,7 mi', self: false, uf: null },
  { ibge: '3521705', name: 'Itaberá', href: null, n4: 10.6e6, valueLabel: '10,6 mi', self: true, uf: null },
  { ibge: '3100104', name: 'Abadia', href: '/municipalities/abadia-mg', n4: 1e6, valueLabel: '1 mi', self: false, uf: 'MG' },
]

function draw(r = rows) {
  return render(
    <NeighboursSection
      eyebrow="Vizinhos"
      headline="Itaberá é o 2º entre os 3 da vizinhança"
      lede="Juntos, formam um polo."
      title="Municípios vizinhos"
      caption="Metano acessível (N4)"
      thisLabel="este município"
      emptyText="Nenhum vizinho com potencial calculado."
      rows={r}
      aside={<p>compartilhar</p>}
    />,
  )
}

describe('NeighboursSection', () => {
  it('links each neighbour and highlights the place without a link', () => {
    draw()
    expect(screen.getByRole('heading', { level: 2, name: 'Itaberá é o 2º entre os 3 da vizinhança' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Itapeva' })).toHaveAttribute('href', '/municipalities/itapeva-sp')
    expect(screen.getByRole('link', { name: /Abadia/ })).toHaveTextContent('(MG)')
    expect(screen.queryByRole('link', { name: /Itaberá/ })).toBeNull()
    expect(screen.getByText('este município', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('compartilhar')).toBeInTheDocument()
  })

  it('says so when no neighbour has a bar', () => {
    draw([rows[1]])
    expect(screen.getByText('Nenhum vizinho com potencial calculado.')).toBeInTheDocument()
    // The N4 caption describes bars; above a message it reads as a broken chart.
    expect(screen.queryByText('Metano acessível (N4)')).toBeNull()
  })
})
