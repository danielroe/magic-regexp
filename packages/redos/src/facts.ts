import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { CharSet } from './charset'

import { childNodes } from '@magic-regexp/engine'
import { anyChar, charSetOf, fold, noChar, sampleChar, union } from './charset'

const MAX_RANGES = 64

/** The set, or every character once it holds more ranges than a pattern needs to be told apart. */
function widened(set: CharSet): CharSet {
  return set.length > MAX_RANGES
    ? anyChar
    : set
}

/** What a node matches, without running it. */
export interface Facts {
  /** Whether the node can match the empty string. */
  nullable: boolean
  /** Shortest match, in UTF-16 code units. */
  minLength: number
  /** Longest match, in UTF-16 code units, or `Infinity`. */
  maxLength: number
  /** Characters a match can start with, over-approximated. */
  first: CharSet
}

/** Facts and sample strings for the nodes of one pattern, computed once each. */
export interface FactsApi {
  /** What the node matches. */
  of: (node: AST.Node) => Facts
  /** Every character any leaf of the node can match, over-approximated. */
  consumed: (node: AST.Node) => CharSet
  /**
   * The shortest string the node matches, as code points, preferring characters `avoid` does not name.
   * `null` when no character can be sampled, or when the string would be longer than the sample limit.
   */
  shortest: (node: AST.Node, avoid: ReadonlySet<number>) => readonly number[] | null
  /** A character one of the node's own consuming atoms matches, for when `consumed` has been widened past what it names. */
  member: (node: AST.Node) => number | null
}

function groupByName(parsed: ParsedRegExp, name: string): AST.CapturingGroup | undefined {
  return parsed.groups.find(group => group.name === name)
}

/** A group this reference can read: one that closed before it. A reference into a group it sits in matches the empty string. */
function referencedGroup(parsed: ParsedRegExp, node: AST.Backreference): AST.CapturingGroup | undefined {
  const group = typeof node.ref === 'number'
    ? parsed.groups[node.ref - 1]
    : groupByName(parsed, node.ref)
  return group && group.end <= node.start
    ? group
    : undefined
}

/** Build the facts and sample strings for one parsed pattern, sampling no string longer than `maxSample` code points. */
export function createFacts(parsed: ParsedRegExp, maxSample = 64): FactsApi {
  const cache = new Map<AST.Node, Facts>()
  const consumedCache = new Map<AST.Node, CharSet>()
  const memberCache = new Map<AST.Node, number | null>()
  const shortestCache = new WeakMap<ReadonlySet<number>, Map<AST.Node, readonly number[] | null>>()

  function of(node: AST.Node): Facts {
    const known = cache.get(node)
    if (known)
      return known
    const computed = compute(node)
    const facts = {
      ...computed,
      first: widened(computed.first),
    }
    cache.set(node, facts)
    return facts
  }

  function alternativesFacts(alternatives: readonly AST.Alternative[]): Facts {
    let nullable = false
    let minLength = Number.POSITIVE_INFINITY
    let maxLength = 0
    let first: CharSet = noChar
    for (const alternative of alternatives) {
      const facts = of(alternative)
      nullable ||= facts.nullable
      minLength = Math.min(minLength, facts.minLength)
      maxLength = Math.max(maxLength, facts.maxLength)
      first = union(first, facts.first)
    }
    return {
      nullable,
      minLength,
      maxLength,
      first,
    }
  }

  function compute(node: AST.Node): Facts {
    switch (node.type) {
      case 'Pattern':
      case 'CapturingGroup':
      case 'Group':
        return alternativesFacts(node.alternatives)
      case 'Assertion':
        return {
          nullable: true,
          minLength: 0,
          maxLength: 0,
          first: noChar,
        }
      case 'Alternative':
        return sequenceFacts(node.elements)
      case 'Quantifier': {
        if (node.max === 0) {
          return {
            nullable: true,
            minLength: 0,
            maxLength: 0,
            first: noChar,
          }
        }
        const element = of(node.element)
        return {
          nullable: node.min === 0 || element.nullable,
          minLength: element.minLength * node.min,
          maxLength: element.maxLength === 0
            ? 0
            : element.maxLength * node.max,
          first: element.first,
        }
      }
      case 'Backreference': {
        const group = referencedGroup(parsed, node)
        const facts = group
          ? of(group)
          : undefined
        return {
          nullable: true,
          minLength: 0,
          maxLength: facts ? facts.maxLength : Number.POSITIVE_INFINITY,
          first: facts?.first ?? noChar,
        }
      }
      case 'Character':
      case 'CharacterClass':
      case 'CharacterClassRange':
      case 'CharacterSet':
      case 'ExpressionCharacterClass':
      case 'ClassIntersection':
      case 'ClassSubtraction': {
        const set = charSetOf(node, parsed)
        return {
          nullable: false,
          minLength: 1,
          maxLength: 1,
          first: set,
        }
      }
      default:
        return {
          nullable: true,
          minLength: 0,
          maxLength: 0,
          first: noChar,
        }
    }
  }

  function sequenceFacts(elements: readonly AST.Node[]): Facts {
    let nullable = true
    let minLength = 0
    let maxLength = 0
    let first: CharSet = noChar
    for (const element of elements) {
      const facts = of(element)
      minLength += facts.minLength
      maxLength += facts.maxLength
      if (nullable)
        first = union(first, facts.first)
      nullable &&= facts.nullable
    }
    return {
      nullable,
      minLength,
      maxLength,
      first,
    }
  }

  function consumed(node: AST.Node): CharSet {
    const known = consumedCache.get(node)
    if (known)
      return known
    const set = widened(computeConsumed(node))
    consumedCache.set(node, set)
    return set
  }

  function computeConsumed(node: AST.Node): CharSet {
    switch (node.type) {
      case 'Character':
      case 'CharacterClass':
      case 'CharacterClassRange':
      case 'CharacterSet':
      case 'ExpressionCharacterClass':
      case 'ClassIntersection':
      case 'ClassSubtraction':
        return charSetOf(node, parsed)
      case 'Alternative':
        return node.elements.reduce<CharSet>((acc, element) => union(acc, consumed(element)), noChar)
      case 'Pattern':
      case 'CapturingGroup':
      case 'Group':
        return node.alternatives.reduce<CharSet>((acc, alternative) => union(acc, consumed(alternative)), noChar)
      case 'Quantifier':
        return consumed(node.element)
      case 'Backreference': {
        const group = referencedGroup(parsed, node)
        if (!group)
          return noChar
        return parsed.flagsAt(node).ignoreCase
          ? fold(consumed(group))
          : consumed(group)
      }
      case 'Assertion':
        return (node.kind === 'lookahead' || node.kind === 'lookbehind')
          ? node.alternatives.reduce<CharSet>((acc, alternative) => union(acc, consumed(alternative)), noChar)
          : noChar
      default:
        return noChar
    }
  }

  function shortest(node: AST.Node, avoid: ReadonlySet<number>): readonly number[] | null {
    let known = shortestCache.get(avoid)
    if (!known) {
      known = new Map()
      shortestCache.set(avoid, known)
    }
    if (known.has(node))
      return known.get(node)!
    const text = computeShortest(node, avoid)
    known.set(node, text)
    return text
  }

  function computeShortest(node: AST.Node, avoid: ReadonlySet<number>): readonly number[] | null {
    switch (node.type) {
      case 'Pattern':
      case 'CapturingGroup':
      case 'Group': {
        let best: readonly number[] | null = null
        for (const alternative of node.alternatives) {
          const text = shortest(alternative, avoid)
          if (text && (!best || text.length < best.length))
            best = text
          if (best?.length === 0)
            break
        }
        return best
      }
      case 'Alternative': {
        const text: number[] = []
        for (const element of node.elements) {
          const part = shortest(element, avoid)
          if (!part)
            return null
          text.push(...part)
          if (text.length > maxSample)
            return null
        }
        return text
      }
      case 'Quantifier': {
        const element = shortest(node.element, avoid)
        if (!element) {
          return node.min === 0
            ? []
            : null
        }
        if (!element.length)
          return []
        if (element.length * node.min > maxSample)
          return null
        const text: number[] = []
        for (let index = 0; index < node.min; index++)
          text.push(...element)
        return text
      }
      case 'Assertion':
        return []
      case 'Backreference': {
        const group = referencedGroup(parsed, node)
        return group
          ? shortest(group, avoid)
          : []
      }
      case 'Character':
      case 'CharacterClass':
      case 'CharacterClassRange':
      case 'CharacterSet':
      case 'ExpressionCharacterClass':
      case 'ClassIntersection':
      case 'ClassSubtraction': {
        const codePoint = sampleChar(charSetOf(node, parsed), avoid)
        return codePoint === null
          ? null
          : [codePoint]
      }
      case 'ClassStringDisjunction':
        return shortest(node.alternatives[0]!, avoid)
      case 'StringAlternative': {
        const text: number[] = []
        for (const element of node.elements) {
          const part = shortest(element, avoid)
          if (!part)
            return null
          text.push(...part)
        }
        return text
      }
      default:
        return []
    }
  }

  function member(node: AST.Node): number | null {
    if (memberCache.has(node))
      return memberCache.get(node)!
    const codePoint = computeMember(node)
    memberCache.set(node, codePoint)
    return codePoint
  }

  function computeMember(node: AST.Node): number | null {
    switch (node.type) {
      case 'Character':
      case 'CharacterClass':
      case 'CharacterClassRange':
      case 'CharacterSet':
      case 'ExpressionCharacterClass':
      case 'ClassIntersection':
      case 'ClassSubtraction':
        return sampleChar(charSetOf(node, parsed))
      case 'Backreference': {
        const group = referencedGroup(parsed, node)
        return group
          ? member(group)
          : null
      }
      case 'Assertion':
        return null
      default:
        for (const child of childNodes(node)) {
          const codePoint = member(child)
          if (codePoint !== null)
            return codePoint
        }
        return null
    }
  }

  return { of, consumed, shortest, member }
}
