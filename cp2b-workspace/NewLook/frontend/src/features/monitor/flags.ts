/**
 * Switches for the Biomass Monitor (/monitor).
 *
 * Unlike the constants in lib/featureFlags, these read the environment, so the
 * page can be on in the Docker review stack and off in production without a
 * code change. Each one is off unless its variable is exactly '1'. Next.js
 * inlines NEXT_PUBLIC_* at build time, so a production build without them
 * carries the page as a 404 and nothing else.
 *
 * - MONITOR_ENABLED: the page itself. Off until Lucas decides about the
 *   methods embargo (MONITOR_PLAN.md §6 Q3).
 * - MONITOR_TABLE_ENABLED: the "data table" toggle under each figure.
 * - MONITOR_CSV_ENABLED / MONITOR_SVG_ENABLED: the download controls.
 *
 * Lucas, 2026-12-07: build the table and the exports, but render none of their
 * buttons yet. The three last switches stay off until he says otherwise.
 */

const on = (value: string | undefined): boolean => value === '1'

export const MONITOR_ENABLED = on(process.env.NEXT_PUBLIC_MONITOR_ENABLED)
export const MONITOR_TABLE_ENABLED = on(process.env.NEXT_PUBLIC_MONITOR_TABLE_ENABLED)
export const MONITOR_CSV_ENABLED = on(process.env.NEXT_PUBLIC_MONITOR_CSV_ENABLED)
export const MONITOR_SVG_ENABLED = on(process.env.NEXT_PUBLIC_MONITOR_SVG_ENABLED)

/**
 * Development only: answer every Monitor request from the JSON captured by
 * session A from the synthetic bbp release (features/monitor/__fixtures__).
 * The NODE_ENV test lets the bundler drop the loader from production builds.
 */
export const MONITOR_FIXTURES =
  process.env.NODE_ENV !== 'production' && on(process.env.NEXT_PUBLIC_MONITOR_FIXTURES)
