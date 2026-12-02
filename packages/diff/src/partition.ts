import type { IntervalSet } from './intervals'

import { bounds } from './intervals'
import { lineTerminators } from './sets'

/** The alphabet the search reads, cut where either pattern can tell characters apart. */
export interface Partition {
  /** Representative code point of each interval. */
  points: number[]
  /** For a reader of code units, the one or two units the representative is written as. */
  units: number[][]
  /** Whether the interval is a line terminator, which `^` and `$` care about under `m`. */
  lineBreak: boolean[]
  /** Interval indices, most readable first. */
  order: number[]
}

const preferred: readonly number[] = [
  ...range(0x21, 0x7E),
  0x20,
  ...range(0xA1, 0x2FF),
]

function range(lo: number, hi: number): number[] {
  const out: number[] = []
  for (let value = lo; value <= hi; value++) out.push(value)
  return out
}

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
  for (const value of literals) {
    if (value >= lo && value <= hi)
      return value
  }
  for (const value of preferred) {
    if (value >= lo && value <= hi)
      return value
  }
  return lo
}

function ranking(point: number, literals: readonly number[]): number {
  const written = literals.indexOf(point)
  if (written >= 0)
    return written
  const printable = preferred.indexOf(point)
  return literals.length + (printable >= 0
    ? printable
    : preferred.length)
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
