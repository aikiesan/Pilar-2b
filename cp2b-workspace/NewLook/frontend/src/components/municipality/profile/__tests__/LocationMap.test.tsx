/**
 * The location map: drawn as the API served it (paths, labels, points, scale),
 * with the capital label, the reference-city dot and the state inset.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import fixture from '@/lib/__tests__/fixtures/profile-3521705.json'
import { profileDataFrom, type ProfileMap } from '@/lib/profileData'
import LocationMap from '../LocationMap'

const data = profileDataFrom(fixture)!
const map = data.place.map!

function draw(over: Partial<React.ComponentProps<typeof LocationMap>> = {}) {
  return render(
    <LocationMap
      ibge="3521705"
      map={map}
      inset={data.place.inset}
      uf="SP"
      title="Mapa de localização de Itaberá"
      capitalLabel="São Paulo ↗ 246 km"
      scaleLabel="20 km"
      insetCaption="Região imediata de Itapeva"
      {...over}
    />,
  )
}

describe('LocationMap', () => {
  it('draws the shapes, labels, scale and inset from the API', () => {
    const { container } = draw()
    const svg = screen.getByRole('img', { name: 'Mapa de localização de Itaberá' })
    expect(svg).toHaveAttribute('viewBox', '0 0 760 560')
    expect(screen.getByText('Itapeva · 25 km')).toBeInTheDocument()
    expect(screen.getByText('20 km')).toBeInTheDocument()
    expect(screen.getByText('São Paulo ↗ 246 km')).toBeInTheDocument()
    expect(screen.getByText('Região imediata de Itapeva')).toBeInTheDocument()
    // self + neighbours + others + states, each a path; the inset adds its own.
    const hero = container.querySelector('svg[viewBox="0 0 760 560"]')!
    expect(hero.querySelectorAll('path')).toHaveLength(1 + map.neighbours.length + map.others.length + map.states.length)
    expect(container.querySelector('svg[viewBox="0 0 220 150"]')).not.toBeNull()
    expect(hero.querySelector('circle')).toHaveAttribute('cx', '456.1')
  })

  it('anchors an end-anchored city label at its end', () => {
    const labels: ProfileMap['labels'] = [{ text: 'Patos · 9 km', x: 600, y: 300, kind: 'city', anchor: 'end' }]
    draw({ map: { ...map, labels } })
    expect(screen.getByText('Patos · 9 km')).toHaveAttribute('text-anchor', 'end')
  })

  it('leaves out the capital label for the capital itself', () => {
    draw({ capitalLabel: null })
    expect(screen.queryByText(/↗/)).toBeNull()
  })

  it('draws no inset when the API served none', () => {
    const { container } = draw({ inset: null, insetCaption: null })
    expect(container.querySelector('svg[viewBox="0 0 220 150"]')).toBeNull()
    expect(screen.queryByText('Região imediata de Itapeva')).toBeNull()
  })

  it('writes names as text, never as markup', () => {
    const labels: ProfileMap['labels'] = [{ text: 'A<b>x</b>', x: 1, y: 2, kind: 'other' }]
    const { container } = draw({ map: { ...map, labels } })
    expect(screen.getByText('A<b>x</b>')).toBeInTheDocument()
    expect(container.querySelector('b')).toBeNull()
  })
})
