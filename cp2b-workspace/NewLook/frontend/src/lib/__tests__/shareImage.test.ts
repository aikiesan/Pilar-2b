/**
 * The share image's content mark and cache header (PR 5a design, section 4):
 * the URL changes whenever what the image shows changes, and only a URL whose
 * mark matches the current image is cached for a year.
 */
import { IMMUTABLE_YEAR, SHARE_IMAGE_LAYOUT, SHORT, shareImageCacheControl, shareImageMark } from '../shareImage'

const itabera = { methodVersion: 'CP2b v5.1 (24/09/2026)', n4: 10.6e6, name: 'Itaberá' }

describe('shareImageMark', () => {
  it('is 8 lowercase hex characters, stable for the same content', () => {
    const mark = shareImageMark(itabera)
    expect(mark).toMatch(/^[0-9a-f]{8}$/)
    expect(shareImageMark({ ...itabera })).toBe(mark)
  })

  it('changes when only the figure changes', () => {
    expect(shareImageMark({ ...itabera, n4: 10.7e6 })).not.toBe(shareImageMark(itabera))
  })

  it('changes when only the method version changes', () => {
    expect(shareImageMark({ ...itabera, methodVersion: 'CP2b v5.2' })).not.toBe(shareImageMark(itabera))
  })

  it('changes when the layout or wording version changes', () => {
    // Copy and layout are not in the data: bumping the version is what renames the URL.
    expect(shareImageMark(itabera, SHARE_IMAGE_LAYOUT)).toBe(shareImageMark(itabera))
    expect(shareImageMark(itabera, SHARE_IMAGE_LAYOUT + 1)).not.toBe(shareImageMark(itabera))
  })

  it('tells no figure from a served 0', () => {
    expect(shareImageMark({ ...itabera, n4: null })).not.toBe(shareImageMark({ ...itabera, n4: 0 }))
  })
})

describe('shareImageCacheControl', () => {
  const mark = shareImageMark(itabera)

  it('caches a matching URL for a year', () => {
    expect(shareImageCacheControl(mark, mark)).toBe(IMMUTABLE_YEAR)
    expect(IMMUTABLE_YEAR).toBe('public, max-age=31536000, immutable')
  })

  it('caches a stale, forged or missing mark for five minutes', () => {
    expect(shareImageCacheControl('deadbeef', mark)).toBe(SHORT)
    expect(shareImageCacheControl(null, mark)).toBe(SHORT)
    expect(SHORT).toBe('public, max-age=300')
  })
})
