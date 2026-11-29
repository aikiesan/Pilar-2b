/**
 * The top of the profile: where the place is, in words, three figures and the
 * regions, then the map (first on a phone, beside the text on a wide screen).
 */
import React from 'react'
import { render, screen, within } from '@testing-library/react'
import PlaceHero from '../PlaceHero'

jest.mock('@/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const props: React.ComponentProps<typeof PlaceHero> = {
  breadcrumb: <nav aria-label="breadcrumb">Início</nav>,
  eyebrow: 'Município de São Paulo',
  heading: 'Onde fica Itaberá (SP)',
  answer: 'Itaberá fica no sul do estado de São Paulo, a 25 km de Itapeva e 246 km da capital, em linha reta.',
  facts: [
    { label: 'Habitantes', value: '17.983', note: 'Censo 2022' },
    { label: 'Área', value: '1.100 km²', note: 'IBGE 2024' },
    { label: 'Densidade', value: '16/km²', note: 'SP: 179' },
  ],
  chips: [
    { label: 'Região intermediária', value: 'Sorocaba' },
    { label: 'Região imediata', value: 'Itapeva' },
    { label: 'Código IBGE', value: '3521705' },
  ],
  actions: { mapHref: '/map?m=3521705', mapLabel: 'Abrir no mapa interativo', compareHref: '#vizinhos', compareLabel: 'Comparar com vizinhos' },
  search: <details><summary>Não é seu município? Troque</summary></details>,
  map: <svg role="img" aria-label="mapa" />,
  mapCaption: 'Fonte: IBGE',
}

describe('PlaceHero', () => {
  it('answers where the place is, with figures and regions', () => {
    render(<PlaceHero {...props} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Onde fica Itaberá (SP)' })).toBeInTheDocument()
    expect(screen.getByText(props.answer!)).toBeInTheDocument()
    const population = screen.getByText('17.983')
    expect(population.closest('dl')).not.toBeNull()
    expect(within(population.closest('div')!).getByText('Habitantes')).toBeInTheDocument()
    expect(screen.getByText('SP: 179')).toBeInTheDocument()
    expect(screen.getByText('Sorocaba')).toBeInTheDocument()
    expect(screen.getByText('3521705')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Abrir no mapa interativo/ })).toHaveAttribute('href', '/map?m=3521705')
    expect(screen.getByRole('link', { name: 'Comparar com vizinhos' })).toHaveAttribute('href', '#vizinhos')
    expect(screen.getByText('Fonte: IBGE')).toBeInTheDocument()
  })

  it('puts the map after the text in reading order but first on a phone', () => {
    const { container } = render(<PlaceHero {...props} />)
    const h1 = screen.getByRole('heading', { level: 1 })
    const map = screen.getByRole('img', { name: 'mapa' })
    expect(h1.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(container.querySelector('#onde-fica figure')?.closest('[class*="order-first"]')).not.toBeNull()
  })

  it('without the profile keeps the heading, figures and regions, and drops map and answer', () => {
    render(<PlaceHero {...props} answer={null} map={null} mapCaption={null} facts={props.facts.slice(0, 1)} />)
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'mapa' })).toBeNull()
    expect(screen.queryByText(/fica no sul/)).toBeNull()
    expect(screen.getByText('17.983')).toBeInTheDocument()
    expect(screen.getByText('Itapeva')).toBeInTheDocument()
  })

  it('links a chip that has an address, and keeps the others as text', () => {
    const chips = [
      { label: 'Região imediata', value: 'Itapeva', href: '/municipalities/region/itapeva-sp' },
      { label: 'Código IBGE', value: '3521705' },
    ]
    render(<PlaceHero {...props} chips={chips} />)
    expect(screen.getByRole('link', { name: 'Itapeva' })).toHaveAttribute('href', '/municipalities/region/itapeva-sp')
    expect(screen.queryByRole('link', { name: '3521705' })).toBeNull()
  })
})
