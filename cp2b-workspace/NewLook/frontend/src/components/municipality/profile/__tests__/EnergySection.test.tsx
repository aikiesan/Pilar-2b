/**
 * "Energia" (PR 4 design): the dark hook with the N4 figure, rank, electricity,
 * the mix and the two buttons, then the existing biogas panels; without N4 only
 * the short "em cálculo" box, with no number.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import EnergySection, { type EnergyHookView } from '../EnergySection'

jest.mock('@/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const hook: EnergyHookView = {
  eyebrow: 'E o que sobra da colheita?',
  heading: 'O que sobra da soja e do milho pode virar gás',
  body: 'Depois da colheita…',
  big: '10,6 milhões',
  bigCaption: 'de Nm³ de metano por ano',
  stats: [
    { label: 'No estado', value: '164º de 645' },
    { label: 'Em eletricidade', value: '≈ 36,9 GWh/ano' },
  ],
  mixLabel: 'De onde viria o metano',
  mix: [
    { key: 'soybean', label: 'Soja', value: 5.61e6, share: '53%', color: '#5CA032' },
    { key: 'corn', label: 'Milho', value: 4.64e6, share: '44%', color: '#5CA032' },
  ],
  note: 'A eletricidade usa os fatores da calculadora: 35,8 MJ/Nm³ e 35% de eficiência no gerador.',
  simulate: { href: '/calculator?m=3521705&a=soy', label: 'Simular uma usina em Itaberá' },
  how: { href: '/method', label: 'Como calculamos' },
}
const steps = [
  { title: 'Resíduo vira energia', body: 'a' },
  { title: 'Biometano no lugar do diesel', body: 'b' },
  { title: 'O digestato volta à terra', body: 'c' },
]

describe('EnergySection', () => {
  it('draws the hook, the buttons, the panels and the steps', () => {
    render(
      <EnergySection hook={hook} pending={null} steps={steps}>
        <p>painéis</p>
      </EnergySection>,
    )
    expect(screen.getByRole('heading', { level: 2, name: hook.heading })).toBeInTheDocument()
    expect(screen.getByText('10,6 milhões')).toBeInTheDocument()
    expect(screen.getByText('≈ 36,9 GWh/ano')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Simular uma usina em Itaberá' })).toHaveAttribute(
      'href',
      '/calculator?m=3521705&a=soy',
    )
    expect(screen.getByRole('link', { name: 'Como calculamos' })).toBeInTheDocument()
    expect(screen.getByText('Soja')).toBeInTheDocument()
    expect(screen.getByText('painéis')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(steps.map((s) => s.title))
  })

  it('leaves out the buttons it is not given', () => {
    render(<EnergySection hook={{ ...hook, simulate: null, how: null }} pending={null} steps={steps} />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('leaves out the mix and its note when there is no methane to split', () => {
    render(<EnergySection hook={{ ...hook, mix: [], stats: [] }} pending={null} steps={[]} />)
    expect(screen.queryByText('De onde viria o metano')).toBeNull()
    expect(screen.queryByText(/fatores da calculadora/)).toBeNull()
  })

  it('shows only the pending box without N4', () => {
    render(
      <EnergySection
        hook={null}
        pending={{ title: 'Potencial de biogás em cálculo para Bahia', body: 'Ainda não.', link: { href: '/method', label: 'Conheça o método' } }}
        steps={[]}
      >
        <p>painéis</p>
      </EnergySection>,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Potencial de biogás em cálculo para Bahia' })).toBeInTheDocument()
    expect(screen.queryByText('painéis')).toBeNull()
    expect(screen.queryByText(/GWh/)).toBeNull()
  })
})

it('links a stat that has an address (the rank to the state ranking)', () => {
  const stats = [
    { label: 'No estado', value: '164º de 645', href: '/municipalities/ranking/sp' },
    { label: 'Em eletricidade', value: '≈ 36,9 GWh/ano' },
  ]
  render(<EnergySection hook={{ ...hook, stats }} pending={null} steps={steps} />)
  expect(screen.getByRole('link', { name: '164º de 645' })).toHaveAttribute('href', '/municipalities/ranking/sp')
  expect(screen.queryByRole('link', { name: '≈ 36,9 GWh/ano' })).toBeNull()
})
