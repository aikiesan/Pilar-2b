/**
 * Reads the Biomass Monitor API (/api/v1/monitor) from the browser.
 *
 * Values come back exactly as the API sends them; this file never computes,
 * rounds or fills anything. Errors keep the API's own `{code, message}` so the
 * page can say "not in this release" instead of showing a number.
 */
import { MONITOR_FIXTURES } from '../flags'
import type { ApiErrorBody } from './types'

export type Route =
  | 'releases'
  | 'crops'
  /** The crops of one state or region: the years each has a value in, and its latest area. */
  | 'place-crops'
  | 'areas'
  | 'timeseries'
  | 'coverage'
  | 'checks'
  | 'geometry'
  | 'map'
  /** Outside bbp: PPM herds and aquaculture, SNIS urban waste (PR #84). No release. */
  | 'feedstock-map'
  /** The same variables over their years, for a municipality, a state, a region or Brazil. */
  | 'feedstock-timeseries'

export type Params = Record<string, string | number | undefined | null>

export class MonitorApiError extends Error {
  /** HTTP status; 0 when the request never reached the API (network, or no dev sample). */
  readonly status: number
  readonly code: string

  constructor(status: number, body: ApiErrorBody) {
    super(body.message)
    this.name = 'MonitorApiError'
    this.status = status
    this.code = body.code
  }
}

/** The query string with empty params left out and keys sorted, so equal requests read the same. */
export function queryString(params: Params): string {
  const search = new URLSearchParams()
  for (const key of Object.keys(params).sort()) {
    const value = params[key]
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  return search.toString()
}

export function monitorUrl(route: Route, params: Params = {}): string {
  const base = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '')
  const query = queryString(params)
  return `${base}/api/v1/monitor/${route}${query ? `?${query}` : ''}`
}

async function fromApi<T>(route: Route, params: Params, signal?: AbortSignal): Promise<T> {
  const response = await fetch(monitorUrl(route, params), { signal, headers: { Accept: 'application/json' } })
  if (!response.ok) {
    let body: ApiErrorBody = { code: 'http_error', message: response.statusText }
    try {
      const parsed = (await response.json()) as Partial<ApiErrorBody>
      if (typeof parsed.code === 'string') body = { code: parsed.code, message: String(parsed.message ?? '') }
    } catch {
      // keep the status text
    }
    throw new MonitorApiError(response.status, body)
  }
  return (await response.json()) as T
}

/**
 * One Monitor request. In development with NEXT_PUBLIC_MONITOR_FIXTURES=1 it
 * answers from the captured samples instead; that branch is dropped from
 * production builds (flags.ts).
 */
export async function fetchMonitor<T>(
  route: Route,
  params: Params = {},
  options: { signal?: AbortSignal; currentReleaseId?: number } = {}
): Promise<T> {
  if (MONITOR_FIXTURES) {
    const { fromFixture } = await import('./fixtures')
    return fromFixture<T>(route, params, options.currentReleaseId)
  }
  return fromApi<T>(route, params, options.signal)
}
