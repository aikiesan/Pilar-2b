/**
 * The query hooks pass the dev fixture lookup the current release id (from
 * /releases), not the release they ask for, so an older release resolves to
 * its own captured sample instead of the current one.
 */
import React from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fetchMonitor } from '../api/client'
import { useAreas, useCrops, useGeometry, useMapValues, useTimeseries } from '../api/queries'

jest.mock('../api/client', () => ({
  ...jest.requireActual('../api/client'),
  fetchMonitor: jest.fn(async (route: string, params: Record<string, unknown> = {}) =>
    route === 'releases'
      ? { releases: [{ release_id: 4, is_current: true }, { release_id: 3, is_current: false }] }
      : route === 'map'
        ? { crop: params.crop, metric: params.metric, source: params.source, level: params.level, year: params.year }
        : {}
  ),
}))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
)
const callFor = (route: string) => (fetchMonitor as jest.Mock).mock.calls.find(([r]) => r === route)

beforeEach(() => (fetchMonitor as jest.Mock).mockClear())

describe('query hooks', () => {
  it('ask for an older release while naming the current one', async () => {
    const { result } = renderHook(() => useCrops(3), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(callFor('crops')?.[1]).toMatchObject({ release: 3 })
    expect(callFor('crops')?.[2]).toMatchObject({ currentReleaseId: 4 })
  })

  it('name the current release for the map values too', async () => {
    const request = { crop: 'soybean', metric: 'area', source: 'pam', year: 2024, level: 'uf' } as const
    const { result } = renderHook(() => useMapValues(3, request), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(callFor('map')?.[2]).toMatchObject({ currentReleaseId: 4 })
  })

  it('ask for nothing, not even /releases, while no release is given (SP and MG on /map)', async () => {
    renderHook(
      () => {
        useCrops(null)
        useGeometry(null, 'uf')
        useAreas(null, 'rgint')
        useMapValues(null, null)
        useTimeseries(null, null)
      },
      { wrapper }
    )
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(fetchMonitor).not.toHaveBeenCalled()
  })

  it('keep the last map on screen for the same level, never for another level', async () => {
    const base = { crop: 'soybean', metric: 'area', source: 'pam', year: 2024, level: 'uf' } as const
    const { result, rerender } = renderHook(({ request }) => useMapValues(4, request), {
      wrapper,
      initialProps: { request: base as { crop: string; metric: 'area'; source: 'pam'; year: number; level: 'uf' | 'municipality' } },
    })
    await waitFor(() => expect(result.current.data?.level).toBe('uf'))

    rerender({ request: { ...base, year: 2023 } })
    expect(result.current.data?.level).toBe('uf')
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false))

    rerender({ request: { ...base, level: 'municipality' } })
    expect(result.current.data).toBeUndefined()
    await waitFor(() => expect(result.current.data?.level).toBe('municipality'))
  })

  it.each([
    ['crop', { crop: 'sugarcane' }],
    ['quantity', { metric: 'production' }],
    ['source', { source: 'mapbiomas' }],
  ])('never shows the last map under another %s, and still keeps it from one year to the next', async (_what, patch) => {
    type Asked = NonNullable<Parameters<typeof useMapValues>[1]>
    const base = { crop: 'soybean', metric: 'area', source: 'pam', year: 2024, level: 'uf' } as Asked
    const { result, rerender } = renderHook(({ request }) => useMapValues(4, request), { wrapper, initialProps: { request: base } })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    rerender({ request: { ...base, year: 2023 } })
    expect(result.current.data).toMatchObject({ crop: 'soybean', year: 2024 })
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false))

    rerender({ request: { ...base, ...patch } as Asked })
    expect(result.current.data).toBeUndefined()
    await waitFor(() => expect(result.current.data).toMatchObject(patch))
  })
})
