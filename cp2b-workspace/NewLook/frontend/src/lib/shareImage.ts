/**
 * The share image's cache rule (PR 5a design, section 4). Its URL carries a
 * mark of what the image shows (`?v=<mark>`), so a new figure or method
 * version means a new URL; only a URL whose mark matches the current image may
 * be kept for a year, so WhatsApp, LinkedIn or a CDN never freeze an old number.
 */

export const IMMUTABLE_YEAR = 'public, max-age=31536000, immutable'
export const SHORT = 'public, max-age=300'

/**
 * The image's layout and wording, which no data field carries: bump it whenever
 * the drawing or its copy changes, so every share URL changes with it.
 */
export const SHARE_IMAGE_LAYOUT = 1

/** 8 hex characters of FNV-1a 32-bit over the image's content. */
export function shareImageMark(
  p: { methodVersion: string | null; n4: number | null; name: string },
  layout: number = SHARE_IMAGE_LAYOUT,
): string {
  const text = `${layout}|${p.methodVersion ?? ''}|${p.n4 === null ? 'none' : p.n4}|${p.name}`
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/** The year-long header for a URL whose mark matches the image; five minutes otherwise. */
export function shareImageCacheControl(requested: string | null, current: string): string {
  return requested === current ? IMMUTABLE_YEAR : SHORT
}
