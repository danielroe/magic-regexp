import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'

/** Inclusive code point ranges, sorted and disjoint. */
export type CharSet = readonly (readonly [number, number])[]

const MAX_CODE_POINT = 0x10FFFF
const SURROGATES: readonly [number, number] = [0xD800, 0xDFFF]

/** Every code point. */
export const anyChar: CharSet = [
  [0, MAX_CODE_POINT],
]
/** No code point. */
export const noChar: CharSet = []

const foldingPairs: readonly (readonly [number, number])[] = [
  [0x73, 0x17F],
  [0x6B, 0x212A],
  [0xDF, 0x1E9E],
  [0xE5, 0xC5],
]

function intersectRange(a: readonly [number, number], b: readonly [number, number]): readonly [number, number] | undefined {
  const lo = Math.max(a[0], b[0])
  const hi = Math.min(a[1], b[1])
  return lo <= hi
    ? [lo, hi]
    : undefined
}

function covers(set: CharSet, codePoint: number): boolean {
  for (const [lo, hi] of set) {
    if (codePoint >= lo && codePoint <= hi)
      return true
    if (lo > codePoint)
      break
  }
  return false
}

/** Every character of either set. */
export function union(a: CharSet, b: CharSet): CharSet {
  if (!a.length)
    return b
  if (!b.length)
    return a
  const sorted = [
    ...a,
    ...b,
  ].sort((x, y) => x[0] - y[0])
  const out: [number, number][] = []
  for (const range of sorted) {
    const last = out[out.length - 1]
    if (last && range[0] <= last[1] + 1)
      last[1] = Math.max(last[1], range[1])
    else
      out.push([range[0], range[1]])
  }
  return out
}

/** The characters in both sets. */
export function intersect(a: CharSet, b: CharSet): CharSet {
  const out: [number, number][] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    const overlap = intersectRange(a[i]!, b[j]!)
    if (overlap)
      out.push([overlap[0], overlap[1]])
    if (a[i]![1] < b[j]![1])
      i++
    else
      j++
  }
  return out
}

/** The characters in `a` that are not in `b`. */
export function subtract(a: CharSet, b: CharSet): CharSet {
  const out: [number, number][] = []
  let j = 0
  for (const range of a) {
    let lo = range[0]
    const hi = range[1]
    while (j < b.length && b[j]![1] < lo)
      j++
    for (let k = j; k < b.length && b[k]![0] <= hi; k++) {
      if (b[k]![0] > lo)
        out.push([lo, b[k]![0] - 1])
      lo = Math.max(lo, b[k]![1] + 1)
    }
    if (lo <= hi)
      out.push([lo, hi])
  }
  return out
}

/** The characters not in the set. */
export function complement(set: CharSet): CharSet {
  return subtract(anyChar, set)
}

/** Whether the set has no members. */
export function isEmpty(set: CharSet): boolean {
  return set.length === 0
}

function shift(set: CharSet, by: number): CharSet {
  return set.map(([lo, hi]) => [lo + by, hi + by] as const)
}

/** Add the other case of every character a case folding flag would match. */
export function fold(set: CharSet): CharSet {
  let out = union(set, shift(intersect(set, [
    [0x41, 0x5A],
  ]), 0x20))
  out = union(out, shift(intersect(set, [
    [0x61, 0x7A],
  ]), -0x20))
  for (const [a, b] of foldingPairs) {
    if (covers(set, a)) {
      out = union(out, [
        [b, b],
      ])
    }
    if (covers(set, b)) {
      out = union(out, [
        [a, a],
      ])
    }
  }
  return out
}

const lineTerminators: CharSet = [
  [0x0A, 0x0A],
  [0x0D, 0x0D],
  [0x2028, 0x2029],
]
const spaces: CharSet = [
  [0x09, 0x0D],
  [0x20, 0x20],
  [0xA0, 0xA0],
  [0x1680, 0x1680],
  [0x2000, 0x200A],
  [0x2028, 0x2029],
  [0x202F, 0x202F],
  [0x205F, 0x205F],
  [0x3000, 0x3000],
  [0xFEFF, 0xFEFF],
]
const words: CharSet = [
  [0x30, 0x39],
  [0x41, 0x5A],
  [0x5F, 0x5F],
  [0x61, 0x7A],
]

/** The characters the node matches, when it matches a single character. */
export function charSetOf(node: AST.Node, parsed: ParsedRegExp): CharSet {
  switch (node.type) {
    case 'Character':
      return folded([
        [node.value, node.value],
      ], node, parsed)
    case 'CharacterClassRange':
      return folded([
        [node.min.value, node.max.value],
      ], node, parsed)
    case 'CharacterClass': {
      const set = node.elements.reduce<CharSet>((acc, element) => union(acc, charSetOf(element, parsed)), noChar)
      if (!node.negate)
        return set
      return approximate(node)
        ? anyChar
        : complement(set)
    }
    case 'ExpressionCharacterClass': {
      const set = charSetOf(node.expression, parsed)
      if (!node.negate)
        return set
      return approximate(node)
        ? anyChar
        : complement(set)
    }
    case 'ClassIntersection':
      return intersect(charSetOf(node.left, parsed), charSetOf(node.right, parsed))
    case 'ClassSubtraction':
      return approximate(node.right)
        ? charSetOf(node.left, parsed)
        : subtract(charSetOf(node.left, parsed), charSetOf(node.right, parsed))
    case 'CharacterSet': {
      if (node.kind === 'property')
        return anyChar
      let set: CharSet
      switch (node.kind) {
        case 'any':
          set = parsed.flagsAt(node).dotAll
            ? anyChar
            : subtract(anyChar, lineTerminators)
          break
        case 'digit':
          set = [
            [0x30, 0x39],
          ]
          break
        case 'space':
          set = spaces
          break
        default:
          set = words
      }
      set = folded(set, node, parsed)
      return node.kind !== 'any' && node.negate
        ? complement(set)
        : set
    }
    case 'ClassStringDisjunction':
      return node.alternatives.reduce<CharSet>((acc, alternative) => union(acc, charSetOf(alternative, parsed)), noChar)
    case 'StringAlternative':
      return node.elements.reduce<CharSet>((acc, element) => union(acc, charSetOf(element, parsed)), noChar)
    default:
      return noChar
  }
}

/** Whether the set read for the node is wider than what it matches, so it cannot say what to leave out. */
function approximate(node: AST.Node): boolean {
  switch (node.type) {
    case 'CharacterSet':
      return node.kind === 'property'
    case 'CharacterClass':
      return node.elements.some(approximate)
    case 'ExpressionCharacterClass':
      return approximate(node.expression)
    case 'ClassIntersection':
    case 'ClassSubtraction':
      return approximate(node.left) || approximate(node.right)
    default:
      return false
  }
}

function folded(set: CharSet, node: AST.Node, parsed: ParsedRegExp): CharSet {
  return parsed.flagsAt(node).ignoreCase
    ? fold(set)
    : set
}

const preferredSamples = [
  0x61,
  0x62,
  0x30,
  0x31,
  0x20,
  0x5F,
  0x2D,
  0x2E,
  0x21,
  0x41,
  0x5A,
  0x3D,
  0x3A,
  0x40,
  0x23,
  0x2F,
  0x2B,
  0x7E,
  0x25,
  0x3B,
  0x2C,
  0x09,
  0x0A,
]

/**
 * A character the set holds, preferring a familiar printable one that `avoid` does not name.
 * `avoid` is only a preference: a set whose members are all named there still gives one up. Surrogates are never returned.
 */
export function sampleChar(set: CharSet, avoid: ReadonlySet<number> = new Set()): number | null {
  for (const codePoint of preferredSamples) {
    if (!avoid.has(codePoint) && covers(set, codePoint))
      return codePoint
  }
  for (const [lo, hi] of set) {
    for (let codePoint = Math.max(lo, 0x20); codePoint <= hi; codePoint++) {
      if (codePoint >= SURROGATES[0] && codePoint <= SURROGATES[1])
        codePoint = SURROGATES[1]
      else if (!avoid.has(codePoint))
        return codePoint
    }
  }
  for (const [lo, hi] of set) {
    for (let codePoint = lo; codePoint <= Math.min(hi, 0x1F); codePoint++) {
      if (!avoid.has(codePoint))
        return codePoint
    }
  }
  return firstMember(set)
}

/** The lowest character of the set that is not a surrogate, whatever else is wanted. */
function firstMember(set: CharSet): number | null {
  for (const [lo, hi] of set) {
    if (lo < SURROGATES[0])
      return lo
    if (hi > SURROGATES[1])
      return Math.max(lo, SURROGATES[1] + 1)
  }
  return null
}
