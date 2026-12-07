/**
 * Keeps only the best `limit` items of a stored set plus lazily expanded
 * sources (recurring series), without expanding sources that provably cannot
 * place anything in the result.
 *
 * `bound` is the position of the best item a source could still produce (its
 * earliest possible start, or its latest). Sources must come ordered by it,
 * best first. `beyond(bound, cutoff)` tells whether that best item is
 * strictly worse than the current cutoff (the position of the `limit`-th
 * best item so far): then neither this source nor any later one can enter the
 * result, because the cutoff only ever improves. Ties are never skipped
 * (`beyond` must be strict), so the id tie-break in `compare` stays exact.
 *
 * The result equals sorting everything with `compare` and slicing `limit`.
 */
export type TopSource<T> = {
  bound: number
  /** Items of the source; `cutoff` is the current one, or null while unknown. */
  expand: (cutoff: number | null) => T[]
}

export function collectTop<T>(
  initial: readonly T[],
  sources: Iterable<TopSource<T>>,
  options: {
    limit: number
    compare: (a: T, b: T) => number
    startOf: (item: T) => number
    beyond: (bound: number, cutoff: number) => boolean
  }
): T[] {
  const { limit, compare, startOf, beyond } = options
  if (limit <= 0) return []
  let items = [...initial]
  let cutoff: number | null = null

  // Sort and truncate to `limit`; the last kept item becomes the cutoff.
  const prune = () => {
    items.sort(compare)
    if (items.length >= limit) {
      items.length = limit
      const last = items[limit - 1]
      if (last) cutoff = startOf(last)
    }
  }
  if (items.length >= limit) prune()

  for (const source of sources) {
    if (cutoff !== null && beyond(source.bound, cutoff)) break
    for (const item of source.expand(cutoff)) items.push(item)
    // Memory stays within a few `limit`s however many sources there are.
    if (items.length > limit * 2) prune()
  }
  items = items.toSorted(compare)
  return items.slice(0, limit)
}
