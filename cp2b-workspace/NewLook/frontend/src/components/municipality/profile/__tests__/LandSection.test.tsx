/**
 * "A terra": MapBiomas land cover stacked over 41 years, the year the leading
 * crop passed pasture marked, and three groups before and after.
 */
import React from 'react'
import { render, screen, within } from '@testing-library/react'
import fixture from '@/lib/__tests__/fixtures/profile-3521705.json'
import { profileDataFrom, type ProfileLand } from '@/lib/profileData'
import LandSection, { type LandLabels } from '../LandSection'

const land = profileDataFrom(fixture)!.land!
const fmt = (n: number) => new Intl.NumberFormat('pt-BR').format(Math.round(n))
const GROUPS: Record<string, string> = {
  forest: 'Vegetação nativa', pasture: 'Pastagem', cane: 'Cana', soy: 'Soja', crops: 'Outras lavouras',
  silviculture: 'Silvicultura', mosaic: 'Mosaico de usos', urban: 'Área urbana', other: 'Outros',
}
const labels: LandLabels = {
  eyebrow: 'A terra',
  title: 'Cobertura e uso da terra',
  caption: (first, last) => `Hectares por classe, ${first} a ${last}`,
  group: (g) => GROUPS[g],
  unit: 'ha',
  year: 'Ano',
  source: 'Fonte: MapBiomas, Coleção 11',
}

function draw(l: ProfileLand = land, headline = 'Desde 2006, há mais soja do que pasto') {
  return render(<LandSection land={l} headline={headline} lede="Em 1985 a pastagem cobria 53% de Itaberá." labels={labels} fmt={fmt} />)
}

describe('LandSection', () => {
  it('heads the chapter and marks the crossing year', () => {
    const { container } = draw()
    expect(screen.getByRole('heading', { level: 2, name: 'Desde 2006, há mais soja do que pasto' })).toBeInTheDocument()
    const marker = container.querySelector('[data-chart="land"] [data-marker]')
    expect(marker).not.toBeNull()
    expect(within(marker as HTMLElement).getByText('2006')).toBeInTheDocument()
  })

  it('compares pasture, the leading crop and native vegetation, first and last year', () => {
    draw()
    const duo = screen.getByRole('list', { name: 'Cobertura e uso da terra' })
    expect(within(duo).getByText('Pastagem').closest('li')).toHaveTextContent('58.142 → 8.798 ha')
    expect(within(duo).getByText('Soja').closest('li')).toHaveTextContent('4.241 → 57.547 ha')
    expect(within(duo).getByText('Vegetação nativa').closest('li')).toHaveTextContent('21.624 → 20.241 ha')
  })

  it('lists in the legend only the groups present', () => {
    draw({ ...land, series: { ...land.series, cane: land.years.map(() => 0) } })
    const legend = screen.getByRole('list', { name: 'Hectares por classe, 1985 a 2025' })
    expect(within(legend).queryByText('Cana')).toBeNull()
    expect(within(legend).getByText('Soja')).toBeInTheDocument()
  })

  it('has no marker when no crop passed pasture', () => {
    const { container } = draw(
      { years: [1985, 2025], series: { pasture: [300, 250], soy: [10, 200], forest: [100, 100] } },
      'Pastagem cobre 45% de Uberlândia',
    )
    expect(container.querySelector('[data-marker]')).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: /cobre \d+%/ })).toBeInTheDocument()
  })

  it('keeps the first and last year labels inside the chart', () => {
    const { container } = draw()
    const ticks = Array.from(container.querySelectorAll('[data-chart="land"] [data-tick]'))
    expect(ticks[0]).toHaveTextContent('1985')
    expect(ticks[0]).toHaveAttribute('text-anchor', 'start')
    expect(ticks.at(-1)).toHaveTextContent('2025')
    expect(ticks.at(-1)).toHaveAttribute('text-anchor', 'end')
  })

  it('hides its table in a wrapper, since a table ignores the 1px width of sr-only and widens the page', () => {
    const { container } = draw()
    const table = container.querySelector('table')!
    expect(table).not.toHaveClass('sr-only')
    expect(table.parentElement).toHaveClass('sr-only')
    expect(table.parentElement!.tagName).toBe('DIV')
  })
})
