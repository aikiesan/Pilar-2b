/**
 * The units of one state ordered by their value, for the side panel's ranked
 * list. Sorting only: the values are the API's, unchanged, and units without
 * a value are left out rather than counted as zero.
 */
export interface Ranked {
  code: string
  value: number
  rank: number
}

export function rankWithin(
  values: Record<string, number | null>,
  ufOf: (code: string) => string | undefined,
  uf: string
): Ranked[] {
  return Object.entries(values)
    .filter((entry): entry is [string, number] => entry[1] !== null && ufOf(entry[0]) === uf)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code, value], i) => ({ code, value, rank: i + 1 }))
}

/** The first `top` rows, plus the selected unit's own row when it falls below them. */
export function shortList(rows: Ranked[], selected: string | null, top = 8): Ranked[] {
  const head = rows.slice(0, top)
  const own = selected ? rows.find(r => r.code === selected) : undefined
  return own && own.rank > top ? [...head, own] : head
}
