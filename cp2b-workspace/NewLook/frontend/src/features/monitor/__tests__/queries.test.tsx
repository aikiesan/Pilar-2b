/**
 * The query hooks pass the dev fixture lookup the current release id (from
 * /releases), not the release they ask for, so an older release resolves to
 * its own captured sample instead of the current one.
 */
import React from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fetchMonitor } from '../api/client'
import { useCrops, useMapValues } from '../api/queries'

jest.mock('../api/client', () => ({
  ...jest.requireActual('../api/client'),
  fetchMonitor: jest.fn(async (route: string) =>
    route === 'releases' ? { releases: [{ release_id: 4, is_current: true }, { release_id: 3, is_current: false }] } : {}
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
})
