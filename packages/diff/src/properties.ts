import type { Interval, IntervalSet } from './intervals'

import { at, merge } from './intervals'

/** Each scanned range, as the string that holds it, the code point it starts at, and the units each of its code points takes. */
let ranges: [string, number, number][] | null = null

const properties = new Map<string, IntervalSet>()

/**
 * The code points a unicode property escape matches, as intervals, scanned once per property, mode and `i` flag.
 *
 * The escape is read exactly as it is written, `\P` included, so the scan carries the `i` flag rather than the caller folding
 * afterwards. The scan is a single `RegExp` over every code point at once, matching a run of them at a time, so it visits one
 * match per run rather than one per character.
 */
export function propertyIntervals(escape: string, unicodeSets: boolean, ignoreCase: boolean): IntervalSet {
  const flags = `${unicodeSets ? 'v' : 'u'}${ignoreCase ? 'i' : ''}`
  const cache = `${flags}|${escape}`
  const cached = properties.get(cache)
  if (cached)
    return cached
  const runs = new RegExp(`(?:${escape})+`, `g${flags}`)
  const one = new RegExp(`^(?:${escape})$`, flags)
  const intervals: Interval[] = []
  for (const [text, base, units] of universes()) {
    for (let match = runs.exec(text); match; match = runs.exec(text))
      intervals.push(at(base + match.index / units, base + (match.index + match[0].length) / units - 1))
  }
  for (let unit = 0xD800; unit <= 0xDFFF; unit++) {
    if (one.test(String.fromCodePoint(unit)))
      intervals.push(at(unit))
  }
  const set = merge(intervals)
  properties.set(cache, set)
  return set
}

/**
 * The ranges to scan, leaving the surrogate block out of them: a lone surrogate would pair with the code point next to it, and
 * the scan would see one character where there are two.
 */
function universes(): [string, number, number][] {
  ranges ??= [
    [
      codePoints(0, 0xD7FF),
      0,
      1,
    ],
    [
      codePoints(0xE000, 0xFFFF),
      0xE000,
      1,
    ],
    [
      codePoints(0x10000, 0x10FFFF),
      0x10000,
      2,
    ],
  ]
  return ranges
}

/** Every code point of the range, in order, as one string. */
function codePoints(lo: number, hi: number): string {
  const chunks: string[] = []
  for (let start = lo; start <= hi; start += 0x1000) {
    const chunk: number[] = []
    for (let codePoint = start; codePoint < Math.min(start + 0x1000, hi + 1); codePoint++)
      chunk.push(codePoint)
    chunks.push(String.fromCodePoint(...chunk))
  }
  return chunks.join('')
}
