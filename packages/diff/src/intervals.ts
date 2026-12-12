/** A run of consecutive code points or code units. */
export interface Interval {
  lo: number
  hi: number
}

/** Sorted, disjoint and non-adjacent intervals. */
export type IntervalSet = readonly Interval[]

/** One interval, from `lo` to `hi` inclusive. */
export function at(lo: number, hi: number = lo): Interval {
  return { lo, hi }
}

/** A set of one interval, from `lo` to `hi` inclusive. */
export function span(lo: number, hi: number = lo): IntervalSet {
  return [
    at(lo, hi),
  ]
}

/** Whether `value` belongs to `set`. */
export function has(set: IntervalSet, value: number): boolean {
  let low = 0
  let high = set.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const interval = set[middle]
    if (value < interval.lo) {
      high = middle - 1
    }
    else if (value > interval.hi) {
      low = middle + 1
    }
    else {
      return true
    }
  }
  return false
}

/** Everything in either set. */
export function union(left: IntervalSet, right: IntervalSet): IntervalSet {
  const out: Interval[] = []
  let i = 0
  let j = 0
  while (i < left.length || j < right.length) {
    if (j === right.length || (i < left.length && left[i].lo <= right[j].lo)) {
      append(out, left[i].lo, left[i].hi)
      i++
    }
    else {
      append(out, right[j].lo, right[j].hi)
      j++
    }
  }
  return out
}

/** Everything in both sets. */
export function intersect(left: IntervalSet, right: IntervalSet): IntervalSet {
  const out: Interval[] = []
  let i = 0
  let j = 0
  while (i < left.length && j < right.length) {
    const lo = Math.max(left[i].lo, right[j].lo)
    const hi = Math.min(left[i].hi, right[j].hi)
    if (lo <= hi)
      out.push({ lo, hi })
    if (left[i].hi < right[j].hi)
      i++
    else
      j++
  }
  return out
}

/** Everything from 0 to `max` that is not in `set`. */
export function complement(set: IntervalSet, max: number): IntervalSet {
  const out: Interval[] = []
  let start = 0
  for (const interval of set) {
    if (interval.lo > start)
      out.push({ lo: start, hi: interval.lo - 1 })
    start = interval.hi + 1
  }
  if (start <= max)
    out.push({ lo: start, hi: max })
  return out
}

/** The same intervals, sorted, with the ones that touch merged together. */
export function merge(intervals: Iterable<Interval>): IntervalSet {
  const out: Interval[] = []
  for (const interval of [...intervals].sort((a, b) => a.lo - b.lo))
    append(out, interval.lo, interval.hi)
  return out
}

/** Every point where `set` starts or stops, as candidates for the alphabet partition. */
export function bounds(sets: readonly IntervalSet[], out: Set<number>): Set<number> {
  for (const set of sets) {
    for (const interval of set) {
      out.add(interval.lo)
      out.add(interval.hi + 1)
    }
  }
  return out
}

function append(out: Interval[], lo: number, hi: number): void {
  const last = out[out.length - 1]
  if (last && lo <= last.hi + 1)
    last.hi = Math.max(last.hi, hi)
  else
    out.push({ lo, hi })
}
