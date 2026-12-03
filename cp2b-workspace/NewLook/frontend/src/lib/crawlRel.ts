/**
 * `rel` for an internal link whose address carries a query string (the map,
 * calculator or comparison opened on a municipality: /map?m=3537503).
 *
 * Every profile links its own variant of those tool pages, so crawlers were
 * handed thousands of URLs that canonicalise to the same three pages. These
 * links are for visitors; nofollow keeps them out of the crawl. A plain path
 * gets no rel and is followed as usual.
 */
export function crawlRel(href: string): 'nofollow' | undefined {
  return href.includes('?') ? 'nofollow' : undefined
}
