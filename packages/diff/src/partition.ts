import type { IntervalSet } from './intervals'

import { bounds } from './intervals'
import { lineTerminators } from './sets'

/** The alphabet the search reads, cut where either pattern can tell characters apart. */
export interface Partition {
  /** Representative code point of each interval. */
  points: number[]
  /** For a reader of code units, the one or two units the representative is written as. */
  units: number[][]
  /** Whether the interval is a line terminator, which `^` and `$` also match beside under `m`. */
  lineBreak: boolean[]
  /** Interval indices, most readable first. */
  order: number[]
}

const space = 0x20
const printable = { low: 0x21, high: 0x7E }
const extended = { low: 0xA1, high: 0x2FF }

/** Cut the alphabet into intervals on which every set of both patterns is constant. */
export function createPartition(
  sides: readonly (readonly IntervalSet[])[],
  literals: readonly number[],
  unicode: boolean,
): Partition {
  const max = unicode ? 0x10FFFF : 0xFFFF
  const cuts = new Set<number>([0, max + 1])
  bounds(sides.flat(), cuts)
  bounds(lineTerminators.map(interval => [interval]), cuts)

  const sorted = [...cuts].sort((a, b) => a - b)
  const points: number[] = []
  const units: number[][] = []
  const lineBreak: boolean[] = []
  for (let index = 0; index < sorted.length - 1; index++) {
    const point = choose(sorted[index], sorted[index + 1] - 1, literals)
    points.push(point)
    units.push(decompose(point))
    lineBreak.push(units[index].length === 1 && isLineTerminator(point))
  }
  return {
    points,
    units,
    lineBreak,
    order: ordering(points, literals),
  }
}

/** Every character either pattern writes out, once each and in code point order. */
export function literalPoints(values: readonly number[]): number[] {
  return [
    ...new Set(values),
  ].sort((a, b) => a - b)
}

function isLineTerminator(unit: number): boolean {
  return unit === 0x0A || unit === 0x0D || unit === 0x2028 || unit === 0x2029
}

function decompose(point: number): number[] {
  return point > 0xFFFF
    ? [0xD800 + ((point - 0x10000) >> 10), 0xDC00 + ((point - 0x10000) & 0x3FF)]
    : [point]
}

/** The most readable code point in the interval: one a pattern writes, then printable ASCII, then anything. */
function choose(lo: number, hi: number, literals: readonly number[]): number {
  const written = lowerBound(literals, lo)
  if (written < literals.length && literals[written] <= hi)
    return literals[written]
  const ascii = firstWithin(lo, hi, printable.low, printable.high)
  if (ascii >= 0)
    return ascii
  if (lo <= space && space <= hi)
    return space
  const latin = firstWithin(lo, hi, extended.low, extended.high)
  return latin >= 0
    ? latin
    : lo
}

/** The lowest value of the range that the interval covers, or -1 when it covers none of it. */
function firstWithin(lo: number, hi: number, low: number, high: number): number {
  return hi < low || lo > high
    ? -1
    : Math.max(lo, low)
}

/** The first index of the sorted values whose value is not below `value`. */
function lowerBound(values: readonly number[], value: number): number {
  let low = 0
  let high = values.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (values[middle] < value)
      low = middle + 1
    else
      high = middle
  }
  return low
}

function ranking(point: number, literals: readonly number[]): number {
  const written = lowerBound(literals, point)
  if (written < literals.length && literals[written] === point)
    return written
  if (point >= printable.low && point <= printable.high)
    return literals.length + point - printable.low
  if (point === space)
    return literals.length + printable.high - printable.low + 1
  if (point >= extended.low && point <= extended.high)
    return literals.length + printable.high - printable.low + 2 + point - extended.low
  return Number.MAX_SAFE_INTEGER
}

function ordering(points: readonly number[], literals: readonly number[]): number[] {
  return points
    .map((point, index) => ({
      rank: ranking(point, literals),
      index,
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(entry => entry.index)
}
