import type { AST } from '@eslint-community/regexpp'
import type { Interval } from '../src/intervals'

import { parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { diff } from '../src'
import { reasonFor, toAutomaton } from '../src/automaton'
import { createFold } from '../src/fold'
import { at, bounds, complement, has, intersect, span, union } from '../src/intervals'
import { createPartition, literalPoints } from '../src/partition'
import { propertyIntervals } from '../src/properties'

describe('intervals', () => {
  it('spans one value by default', () => {
    expect(span(5)).toEqual([
      { lo: 5, hi: 5 },
    ])
    expect(at(2, 4)).toEqual({ lo: 2, hi: 4 })
  })

  it('finds a value by binary search', () => {
    const set = [
      at(1, 3),
      at(7, 9),
    ]
    expect(has(set, 0)).toBe(false)
    expect(has(set, 1)).toBe(true)
    expect(has(set, 3)).toBe(true)
    expect(has(set, 5)).toBe(false)
    expect(has(set, 7)).toBe(true)
    expect(has(set, 10)).toBe(false)
    expect(has([], 0)).toBe(false)
  })

  it('unions overlapping, adjacent and separate runs', () => {
    expect(union([], [])).toEqual([])
    expect(union([
      at(1, 2),
    ], [])).toEqual([
      at(1, 2),
    ])
    expect(union([], [
      at(1, 2),
    ])).toEqual([
      at(1, 2),
    ])
    expect(union([
      at(1, 2),
    ], [
      at(3, 4),
    ])).toEqual([
      at(1, 4),
    ])
    expect(union([
      at(1, 2),
    ], [
      at(2, 5),
    ])).toEqual([
      at(1, 5),
    ])
    expect(union([
      at(1, 2),
    ], [
      at(4, 5),
    ])).toEqual([
      at(1, 2),
      at(4, 5),
    ])
    expect(union([
      at(1, 2),
      at(8, 9),
    ], [
      at(3, 4),
    ])).toEqual([
      at(1, 4),
      at(8, 9),
    ])
  })

  it('intersects runs', () => {
    expect(intersect([
      at(1, 5),
    ], [
      at(2, 3),
    ])).toEqual([
      at(2, 3),
    ])
    expect(intersect([
      at(2, 3),
    ], [
      at(1, 5),
    ])).toEqual([
      at(2, 3),
    ])
    expect(intersect([
      at(1, 2),
    ], [
      at(3, 4),
    ])).toEqual([])
    expect(intersect([
      at(1, 2),
      at(5, 6),
    ], [
      at(2, 5),
    ])).toEqual([
      at(2, 2),
      at(5, 5),
    ])
    expect(intersect([], [
      at(1, 2),
    ])).toEqual([])
  })

  it('complements within a maximum', () => {
    expect(complement([], 5)).toEqual([
      at(0, 5),
    ])
    expect(complement([
      at(0, 2),
    ], 5)).toEqual([
      at(3, 5),
    ])
    expect(complement([
      at(1, 2),
    ], 5)).toEqual([
      at(0, 0),
      at(3, 5),
    ])
    expect(complement([
      at(0, 5),
    ], 5)).toEqual([])
    expect(complement([
      at(3, 9),
    ], 5)).toEqual([
      at(0, 2),
    ])
  })

  it('collects the points where sets start and stop', () => {
    expect([
      ...bounds([
        [
          at(2, 3),
        ],
        [
          at(5, 5),
        ],
      ], new Set<number>()),
    ]).toEqual([2, 4, 5, 6])
  })
})

describe('the alphabet', () => {
  it('picks a representative a pattern writes, then printable ASCII, then anything', () => {
    const written = createPartition([
      [
        [
          at(0x61, 0x63),
        ],
      ],
      [],
    ], [0x62], false)
    expect(written.points).toEqual([
      0x00,
      0x0A,
      0x0B,
      0x0D,
      0x21,
      0x62,
      0x64,
      0x2028,
      0x2029,
      0x202A,
    ])
    expect(written.units[5]).toEqual([0x62])

    const nothing = createPartition([
      [
        [
          at(0x370, 0x37F),
        ],
      ],
      [],
    ], [], true)
    expect(nothing.points[5]).toBe(0x370)
  })

  it('writes a character above the plane as the two units a reader of code units sees', () => {
    const partition = createPartition([
      [
        [
          at(0x10000, 0x10000),
        ],
      ],
      [],
    ], [], true)
    const index = partition.points.indexOf(0x10000)
    expect(partition.units[index]).toEqual([0xD800, 0xDC00])
    expect(partition.lineBreak[index]).toBe(false)
  })

  it('orders intervals by how readable their representative is', () => {
    const partition = createPartition([
      [
        [
          at(0x00, 0x40),
        ],
      ],
      [],
    ], [0x30], false)
    expect(partition.order).toHaveLength(partition.points.length)
    expect(partition.points[partition.order[0]]).toBe(0x30)
    expect(partition.points[partition.order[1]]).toBe(0x41)
  })

  it('drops repeated literal characters', () => {
    expect(literalPoints([0x62, 0x61, 0x62])).toEqual([0x61, 0x62])
  })
})

describe('folding', () => {
  it('closes a set under the `i` flag of its mode', () => {
    const fold = createFold(false, false)
    expect(fold.close(span(0x73))).toEqual([
      at(0x53),
      at(0x73),
    ])
    expect(createFold(false, false)).toBe(fold)
  })

  it('folds the characters above the plane when a set reaches one', () => {
    const fold = createFold(true, true)
    expect(fold.close(span(0x10400))).toEqual([
      at(0x10400),
      at(0x10428),
    ])
  })
})

describe('a unicode property', () => {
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

  /** The intervals a property matches, one code point at a time, the slow way the diff's scan is measured against. */
  function perCodePoint(source: string, flags: string): [number, number][] {
    const regexp = new RegExp(source, `${flags}y`)
    const single = new RegExp(`^(?:${source})$`, flags)
    const matched: number[] = []
    for (const [lo, hi] of [
      [0, 0xD7FF],
      [0xE000, 0xFFFF],
      [0x10000, 0x10FFFF],
    ] as const) {
      const text = codePoints(lo, hi)
      for (let codePoint = lo; codePoint <= hi; codePoint++) {
        regexp.lastIndex = codePoint < 0x10000
          ? codePoint - lo
          : 2 * (codePoint - 0x10000)
        if (regexp.test(text))
          matched.push(codePoint)
      }
    }
    for (let unit = 0xD800; unit <= 0xDFFF; unit++) {
      if (single.test(String.fromCodePoint(unit)))
        matched.push(unit)
    }
    const out: [number, number][] = []
    for (const codePoint of matched.sort((a, b) => a - b)) {
      const last = out[out.length - 1]
      if (last && last[1] + 1 === codePoint)
        last[1] = codePoint
      else
        out.push([codePoint, codePoint])
    }
    return out
  }

  function intervalsOf(set: readonly Interval[]): [number, number][] {
    return set.map(interval => [interval.lo, interval.hi])
  }

  it('scans every code point in one pass, with the intervals a per-code-point scan finds', () => {
    for (const escape of [
      '\\p{Lu}',
      '\\p{White_Space}',
      '\\p{Script=Greek}',
      '\\p{Cs}',
    ])
      expect(intervalsOf(propertyIntervals(escape, false, false))).toEqual(perCodePoint(escape, 'u'))
  }, 120_000)

  it('keeps the surrogate block apart from the code points around it', () => {
    expect(intervalsOf(propertyIntervals('\\p{Cs}', false, false))).toEqual([
      [0xD800, 0xDFFF],
    ])
    expect(intervalsOf(propertyIntervals('\\p{Any}', false, false))).toEqual([
      [0, 0x10FFFF],
    ])
  })

  it('reads the escape as written, with the `i` flag it was given', () => {
    expect(intervalsOf(propertyIntervals('\\P{Lu}', false, true))).toEqual(perCodePoint('\\P{Lu}', 'iu'))
    const upper = propertyIntervals('\\p{Lu}', false, true)
    expect(has(upper, 0x41)).toBe(true)
    expect(has(propertyIntervals('\\P{Lu}', false, true), 0x41)).toBe(true)
    expect(has(propertyIntervals('\\P{Lu}', true, true), 0x41)).toBe(false)
  })

  it('caches the intervals of each escape, mode and flag', () => {
    const plain = propertyIntervals('\\p{Lu}', false, false)
    expect(propertyIntervals('\\p{Lu}', false, false)).toBe(plain)
    expect(propertyIntervals('\\p{Lu}', true, false)).toEqual(plain)
    expect(propertyIntervals('\\p{Lu}', true, false)).not.toBe(plain)
    expect(propertyIntervals('\\p{Lu}', false, true)).not.toEqual(plain)
  })

  it('agrees with folding a property under `i`', () => {
    const folded = createFold(true, true).close(propertyIntervals('\\p{Lu}', false, false))
    expect(intervalsOf(folded)).toEqual(intervalsOf(propertyIntervals('\\p{Lu}', false, true)))
  }, 120_000)
})

describe('the automaton', () => {
  it('refuses to compile what the diff should have refused', () => {
    expect(() => toAutomaton(parse(String.raw`\p{RGI_Emoji}`, 'v'), 100)).toThrow(/properties of strings/)
    expect(() => toAutomaton(parse('a(?=b)'), 100)).toThrow(/assertion/)
  })

  it('gives up once it needs more states than it may have', () => {
    expect(toAutomaton(parse('a{0,100}'), 10)).toBeNull()
    expect(toAutomaton(parse('a'), 0)).toBeNull()
  })

  it('stops building as soon as the budget runs out, however long the count is', () => {
    const start = performance.now()
    expect(toAutomaton(parse('a{1000000000}b'), 10)).toBeNull()
    expect(toAutomaton(parse('(?:a{1000000000}){1000000000}'), 10)).toBeNull()
    expect(performance.now() - start).toBeLessThan(1000)
  })

  it('refuses a node type it does not know', () => {
    expect(reasonFor({ type: 'RegExpLiteral' } as AST.Node)).toBe('the pattern uses syntax the diff does not model')
    expect(reasonFor(parse('a').nodes[0]!)).toBeNull()
  })
})

describe('classes', () => {
  it('reads a nested class and an empty one', () => {
    expect(diff(parse('[[a]]', 'v'), parse('a', 'v'))).toEqual({ kind: 'equivalent' })
    expect(diff(parse('[]'), parse('[^\\s\\S]'))).toEqual({ kind: 'equivalent' })
  })

  it('reads the set operations of a v-mode class', () => {
    expect(diff(parse('[[a-z]&&[b-d]]', 'v'), parse('[b-d]', 'v'))).toEqual({ kind: 'equivalent' })
    expect(diff(parse('[[a-z]--[b-d]]', 'v'), parse('[ae-z]', 'v'))).toEqual({ kind: 'equivalent' })
    expect(diff(parse('[^a--a]', 'v'), parse('[\\s\\S]', 'v'))).toEqual({ kind: 'equivalent' })
  })

  it('keeps the case folding of each part of a class', () => {
    const pairs: [string, string][] = [
      ['[a\\p{Nd}]', 'a|\\p{Nd}'],
      ['[\\p{Nd}a]', 'a|\\p{Nd}'],
      ['[a\\W]', 'a|\\W'],
      ['[B\\p{Nd}c]', 'B|c|\\p{Nd}'],
    ]
    for (const [element, union] of pairs)
      expect(diff(parse(element, 'iu'), parse(union, 'iu'))).toEqual({ kind: 'equivalent' })
  })

  it('reads a class string with thousands of alternatives', () => {
    const alternatives = Array.from({ length: 5000 }, (_, index) => `\\q{\\u{${(0x10000 + 2 * index).toString(16)}}}`).join('')
    const start = performance.now()
    expect(diff(parse(`[${alternatives}]`, 'v'), parse(String.raw`\u{10000}`, 'v'))).toEqual({
      kind: 'different',
      text: '𐀂',
      matchedBy: 'before',
    })
    expect(performance.now() - start).toBeLessThan(500)
  })

  it('reads a class with thousands of elements', () => {
    expect(diff(parse(`[${'a'.repeat(20000)}]`), parse('b'))).toEqual({
      kind: 'different',
      text: 'a',
      matchedBy: 'before',
    })
  })

  it('reads the escapes that stand for a class', () => {
    expect(diff(parse('\\d'), parse('[0-9]'))).toEqual({ kind: 'equivalent' })
    expect(diff(parse('\\s'), parse(String.raw`[\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]`))).toEqual({ kind: 'equivalent' })
    expect(diff(parse('\\W'), parse('[^0-9A-Za-z_]'))).toEqual({ kind: 'equivalent' })
  })
})

describe('a comparison that runs out of room', () => {
  it('gives up while searching, not only while compiling', () => {
    expect(diff(parse('[^a]{3}'), parse('[^b]{3}'), { maxStates: 12 })).toEqual({
      kind: 'unknown',
      reason: 'the patterns are too large to compare',
    })
  })
})
