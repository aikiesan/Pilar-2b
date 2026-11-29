/**
 * "Quem vive": the age pyramid, the census line, town and countryside, and
 * GDP per head. Each chart also carries its numbers as a (visually hidden)
 * table, so the figures are text in the server HTML. A card whose figures
 * were not served is left out, never zeroed.
 */
import React from 'react'
import { render, screen, within } from '@testing-library/react'
import fixture from '@/lib/__tests__/fixtures/profile-3521705.json'
import { profileDataFrom, type ProfilePeople } from '@/lib/profileData'
import PeopleSection, { type PeopleLabels } from '../PeopleSection'

const people = profileDataFrom(fixture)!.people!
const fmt = (n: number) => new Intl.NumberFormat('pt-BR').format(n)
const pct = (n: number) => new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 }).format(n)

const labels: PeopleLabels = {
  eyebrow: 'Quem vive',
  pyramidTitle: 'Pirâmide etária',
  pyramidCaption: 'Pessoas por faixa de idade e sexo',
  age: 'Idade',
  men: 'Homens',
  women: 'Mulheres',
  historyTitle: 'População nos censos',
  historyCaption: (first, last) => `${first} a ${last}`,
  year: 'Ano',
  population: 'Pessoas',
  splitTitle: 'Cidade e campo',
  splitCaption: 'Onde as pessoas moram',
  town: 'Cidade',
  countryside: 'Campo',
  economyTitle: 'Economia',
  gdpNote: (year) => (year ? `PIB por habitante, ${year}` : 'PIB por habitante'),
  gdpValue: (v) => `R$ ${fmt(v)}`,
  source: 'Fonte',
  censusSource: 'IBGE, Censo 2022',
  censusesSource: 'IBGE, censos',
  gdpSource: 'IBGE, PIB dos Municípios',
}

function draw(over: Partial<ProfilePeople> = {}) {
  return render(
    <PeopleSection
      people={{ ...people, ...over }}
      headline="17.983 pessoas, 31% delas no campo"
      lede="Itaberá cresceu até 2000 e depois perdeu moradores."
      labels={labels}
      fmt={fmt}
      pct={pct}
    />,
  )
}

describe('PeopleSection', () => {
  it('heads the chapter with the figures in words', () => {
    draw()
    const section = document.getElementById('pessoas')!
    expect(within(section).getByRole('heading', { level: 2, name: '17.983 pessoas, 31% delas no campo' })).toBeInTheDocument()
    expect(screen.getByText('Itaberá cresceu até 2000 e depois perdeu moradores.')).toBeInTheDocument()
  })

  it('writes the pyramid and the census line as tables too', () => {
    draw()
    const pyramid = screen.getByRole('table', { name: 'Pirâmide etária' })
    expect(within(pyramid).getByText('80+')).toBeInTheDocument()
    const line = screen.getByRole('table', { name: 'População nos censos' })
    expect(within(line).getByText('14.585')).toBeInTheDocument()
  })

  it('shows town and countryside with counts and shares', () => {
    draw()
    expect(screen.getByText('12.320 · 69%')).toBeInTheDocument()
    expect(screen.getByText('5.663 · 31%')).toBeInTheDocument()
  })

  it('leaves out the cards whose figures were not served', () => {
    draw({ gdpPerCapita: null, urban: null })
    expect(screen.queryByText('Economia')).toBeNull()
    expect(screen.queryByText('Cidade e campo')).toBeNull()
  })

  it('shows GDP per head when served', () => {
    draw({ gdpPerCapita: { value: 58842, year: 2023 } })
    expect(screen.getByText('R$ 58.842')).toBeInTheDocument()
    expect(screen.getByText('PIB por habitante, 2023')).toBeInTheDocument()
  })

  it('draws the census line from the first census served', () => {
    const { container } = draw({
      history: [
        { year: 2000, pop: 6704 },
        { year: 2010, pop: 9025 },
        { year: 2022, pop: 13419 },
      ],
    })
    expect(container.querySelectorAll('[data-chart="history"] circle')).toHaveLength(3)
    const rows = within(screen.getByRole('table', { name: 'População nos censos' })).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('2000')
    expect(screen.getByText('2000 a 2022')).toBeInTheDocument()
  })

  it('hides its tables in wrappers, never with sr-only on the table itself', () => {
    const { container } = draw()
    const tables = Array.from(container.querySelectorAll('table'))
    expect(tables).toHaveLength(2)
    for (const table of tables) {
      expect(table).not.toHaveClass('sr-only')
      expect(table.parentElement).toHaveClass('sr-only')
    }
  })
})
