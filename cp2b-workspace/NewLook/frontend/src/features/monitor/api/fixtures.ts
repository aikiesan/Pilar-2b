/**
 * Development-only answers from the JSON samples in ../__fixtures__.
 *
 * Session A captured them from the API running on bbp's synthetic release
 * (random values on real IBGE outlines). They are never edited by hand and
 * never reach a production build: client.ts imports this file only behind
 * MONITOR_FIXTURES, which is false whenever NODE_ENV is 'production'.
 *
 * __fixtures__/index.json maps `route?sorted-query` to `{file, status}`. The
 * samples were taken without `release` for the current release, so a request
 * for the current release id drops it before the lookup.
 */
import { MonitorApiError, queryString, type Params, type Route } from './client'
import type { ApiErrorBody } from './types'

interface IndexEntry {
  file: string
  status: number
}

export function fixtureKey(route: Route, params: Params, currentReleaseId?: number): string {
  const rest: Params = { ...params }
  if (rest.release !== undefined && rest.release !== null && Number(rest.release) === currentReleaseId) {
    delete rest.release
  }
  const query = queryString(rest)
  return query ? `${route}?${query}` : route
}

export async function fromFixture<T>(route: Route, params: Params, currentReleaseId?: number): Promise<T> {
  const index = (await import('../__fixtures__/index.json')).default as Record<string, IndexEntry>
  const entry = index[fixtureKey(route, params, currentReleaseId)]
  if (!entry) throw new MonitorApiError(0, { code: 'no_sample', message: 'No captured sample for this request' })
  const body = (await import(`../__fixtures__/${entry.file}`)).default as unknown
  if (entry.status !== 200) throw new MonitorApiError(entry.status, body as ApiErrorBody)
  return body as T
}
