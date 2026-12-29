/**
 * The units of one state ordered by their value, for the side panel's ranked
 * list. Sorting only: the values are the API's, unchanged. Units without a
 * value are left out, and so is a 0 of an amount, as in the API's `with_value`:
 * bbp drops rows that are all zero, so which zeros are served depends on the
 * other source. A 0 of the ratio (unit "1") is a value and stays.
 */
export interface Ranked {
  code: string
  value: number
  rank: number
}

export function rankWithin(
  values: Record<string, number | null>,
  ufOf: (code: string) => string | undefined,
  uf: string,
  unit?: string
): Ranked[] {
  return Object.entries(values)
    .filter((entry): entry is [string, number] => entry[1] !== null && (entry[1] !== 0 || unit === '1') && ufOf(entry[0]) === uf)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code, value], i) => ({ code, value, rank: i + 1 }))
}

/** The first `top` rows, plus the selected unit's own row when it falls below them. */
export function shortList(rows: Ranked[], selected: string | null, top = 8): Ranked[] {
  const head = rows.slice(0, top)
  const own = selected ? rows.find(r => r.code === selected) : undefined
  return own && own.rank > top ? [...head, own] : head
}
