import type { Interval, IntervalSet } from './intervals'

import { at } from './intervals'

/** Every code point, in order, as one string. */
let universe: string | null = null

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
  const regexp = new RegExp(`(?:${escape})+`, `g${flags}`)
  const text = allCodePoints()
  const intervals: Interval[] = []
  for (let match = regexp.exec(text); match; match = regexp.exec(text))
    intervals.push(at(match[0].codePointAt(0) as number, lastCodePoint(match[0])))
  properties.set(cache, intervals)
  return intervals
}

function allCodePoints(): string {
  if (universe === null) {
    const chunks: string[] = []
    for (let start = 0; start <= 0x10FFFF; start += 0x1000) {
      const chunk: number[] = []
      for (let codePoint = start; codePoint < Math.min(start + 0x1000, 0x110000); codePoint++)
        chunk.push(codePoint)
      chunks.push(String.fromCodePoint(...chunk))
    }
    universe = chunks.join('')
  }
  return universe
}

function lastCodePoint(text: string): number {
  const unit = text.charCodeAt(text.length - 1)
  return unit >= 0xDC00 && unit <= 0xDFFF && text.length > 1
    ? 0x10000 + (text.charCodeAt(text.length - 2) - 0xD800) * 0x400 + (unit - 0xDC00)
    : unit
}
