/** The region map (PR 5b design, 5.3): members over the places around them, named. */
import { render } from '@testing-library/react'
import RegionMap from '../RegionMap'

const map = {
  viewbox: '0 0 760 560',
  members: [
    { ibge: '3521705', name: 'Itaberá', uf: '', d: 'M0 0L1 1Z' },
    { ibge: '3522406', name: 'Itapeva', uf: '', d: 'M2 2L3 3Z' },
  ],
  others: [{ ibge: '4126306', name: 'Sengés', uf: 'PR', d: 'M4 4L5 5Z' }],
  states: [{ uf: 'PR', d: 'M6 6L7 7' }],
  labels: [{ text: 'Itaberá', x: 10, y: 20, kind: 'member' as const }],
  scale: { km: 20, px: 90 },
}

it('draws members, others, borders, labels and a title', () => {
  const { container } = render(<RegionMap map={map} title="Mapa da região de Itapeva" scaleLabel="20 km" />)
  const svg = container.querySelector('svg[role="img"]')!
  expect(svg.querySelector('title')!.textContent).toBe('Mapa da região de Itapeva')
  expect(container.querySelectorAll('[data-kind="member"]')).toHaveLength(2)
  expect(container.querySelectorAll('[data-kind="other"]')).toHaveLength(1)
  expect(container.querySelectorAll('[data-kind="state"]')).toHaveLength(1)
  expect(container.textContent).toContain('Itaberá')
  expect(container.textContent).toContain('20 km')
})
