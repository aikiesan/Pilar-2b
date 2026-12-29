/**
 * The series chart with gaps: both charts share one year axis, a lone point
 * is still drawn, and a line never bridges a year without a value.
 */
import React from 'react'
import { render } from '@testing-library/react'
import SeriesChart, { yearTicks } from '../components/SeriesChart'
import type { TimeseriesResponse } from '../api/types'

jest.mock('next-intl', () => jest.requireActual('@/test/mocks/next-intl-real'))

const point = (year: number, value: number | null) => ({ year, value, min: null, max: null, preliminary: false, flag: null })

const response = (pam: [number, number | null][], ratio: [number, number | null][]): TimeseriesResponse => ({
  release_id: 4,
  release_label: 'test',
  release_version: '0.1.0',
  crop: 'soybean',
  level: 'municipality',
  code: '5102504',
  metric: 'area',
  unit: 'ha',
  spatial_unit: 'municipality',
  series: [
    { source: 'mapbiomas', rule: 'mapbiomas_zonal_sum', label_key: 'observed', points: [] },
    { source: 'pam', rule: 'pam_declared', label_key: 'declared', points: pam.map(([y, v]) => point(y, v)) },
  ],
  ratio: { unit: '1', rule: 'obs_over_dec', points: ratio.map(([year, value]) => ({ year, value, preliminary: false })) },
})

const draw = (data: TimeseriesResponse) => {
  const { container } = render(<SeriesChart data={data} preliminaryYears={[]} showPreliminary={false} compact />)
  const [main, ratio] = Array.from(container.querySelectorAll('svg'))
  return { main, ratio }
}
const xs = (svg: SVGElement) => Array.from(svg.querySelectorAll('circle')).map(c => Number(c.getAttribute('cx')))
const subpaths = (svg: SVGElement) =>
  Array.from(svg.querySelectorAll('path')).reduce((n, p) => n + (p.getAttribute('d')?.match(/M/g)?.length ?? 0), 0)

describe('SeriesChart', () => {
  it('marks a ratio with a single year, where a bare line would draw nothing', () => {
    const { ratio } = draw(response([[2020, 10], [2021, 12], [2022, 11]], [[2021, 1.2]]))
    expect(ratio.querySelectorAll('circle')).toHaveLength(1)
  })

  it('places ratio years on the same axis as the series above', () => {
    const { main, ratio } = draw(response([[2018, 10], [2019, 12], [2020, 11]], [[2019, 1.1], [2020, 0.9]]))
    expect(xs(ratio)).toEqual(xs(main).slice(1))
  })

  it('keeps a ratio year without a series value inside the axis', () => {
    const { main, ratio } = draw(response([[2018, 10], [2019, 12]], [[2019, 1.1], [2020, 0.9]]))
    const left = Math.min(...xs(main))
    expect(xs(ratio)).toHaveLength(2)
    for (const x of xs(ratio)) expect(x).toBeGreaterThanOrEqual(left)
  })

  it('spaces years by time and breaks the line across missing years', () => {
    const { main, ratio } = draw(
      response([[2018, 10], [2019, 12], [2020, null], [2024, 9]], [[2018, 1.1], [2019, 1.2], [2024, 0.8]])
    )
    const [a, b, c] = xs(main)
    expect(c - a).toBeCloseTo((b - a) * 6)
    expect(subpaths(main)).toBe(1)
    expect(subpaths(ratio)).toBe(1)
  })

  it('keeps year labels apart on a long series (bbp: 2008 to 2025, compact)', () => {
    const years = Array.from({ length: 18 }, (_, i) => 2008 + i)
    const { main } = draw(response(years.map(y => [y, 10 + (y % 3)]), []))
    const labels = Array.from(main.querySelectorAll('text'))
      .filter(t => /^\d{4}$/.test(t.textContent ?? ''))
      .map(t => ({ year: Number(t.textContent), x: Number(t.getAttribute('x')) }))
    expect(labels.at(-1)?.year).toBe(2025)
    for (let i = 1; i < labels.length; i++) expect(labels[i].x - labels[i - 1].x).toBeGreaterThanOrEqual(34)
  })

  it('names the flags even when no year has a value', () => {
    const data = response([], [])
    data.series[1].points = [2020, 2021].map(year => ({ ...point(year, null), flag: 'suppressed' as const }))
    const { container } = render(<SeriesChart data={data} preliminaryYears={[]} showPreliminary={false} compact />)
    expect(container.querySelector('svg')).toBeNull()
    expect(container.textContent).toMatch(/2020, 2021/)
  })
})

describe('yearTicks', () => {
  it('labels every year when there is room, and always the last year', () => {
    expect(yearTicks(2018, 2021, 50)).toEqual([2018, 2019, 2020, 2021])
    expect(yearTicks(1985, 2024, 16.8)).toEqual([1985, 1990, 1995, 2000, 2005, 2010, 2015, 2020, 2024])
  })

  it('drops a round year too close to the last one', () => {
    // Every 2 years at 20 px a year: 2024 would sit 20 px from 2025.
    expect(yearTicks(2008, 2025, 20).slice(-2)).toEqual([2022, 2025])
  })

  it('labels a single year once', () => {
    expect(yearTicks(2024, 2024, 0)).toEqual([2024])
  })
})
