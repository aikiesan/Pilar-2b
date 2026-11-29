/**
 * "Perguntas" (PR 4 design): every question and answer visible in the HTML, as
 * a definition list; no section without questions.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import QuestionsSection from '../QuestionsSection'

const items = [
  { id: 'people', q: 'Quantos habitantes tem Itaberá?', a: '17.983 pessoas no Censo 2022 (IBGE).' },
  { id: 'size', q: 'Qual é o tamanho de Itaberá?', a: '1.100 km² (IBGE).' },
]

describe('QuestionsSection', () => {
  it('shows each question with its answer', () => {
    const { container } = render(
      <QuestionsSection eyebrow="Perguntas" heading="Sobre Itaberá" lede="Respostas curtas." items={items} />,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Sobre Itaberá' })).toBeInTheDocument()
    expect([...container.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(items.map((i) => i.q))
    expect([...container.querySelectorAll('dd')].map((d) => d.textContent)).toEqual(items.map((i) => i.a))
    expect(container.querySelector('details')).toBeNull()
  })

  it('renders nothing without questions', () => {
    const { container } = render(<QuestionsSection eyebrow="Perguntas" heading="Sobre X" lede="" items={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
