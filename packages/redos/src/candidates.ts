import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { CharSet } from './charset'
import type { FactsApi } from './facts'

import { childNodes } from '@magic-regexp/engine'
import { intersect, isEmpty, noChar, union } from './charset'

/** Why a quantifier is worth a probe. */
export type CandidateKind = 'nested' | 'alternation' | 'sequence' | 'retries'

/** A set a pump character can come from, and the node to quote when the set is used. */
export interface PumpSource {
  set: CharSet
  node: AST.Node
}

/** A place in the pattern the static scan expects to backtrack badly. */
export interface Candidate {
  kind: CandidateKind
  /** The quantifier the report names. */
  quantifier: AST.Quantifier
  /** Start offset of the part of the source to quote. */
  from: number
  /** End offset of the part of the source to quote. */
  to: number
  /** Where a pump character can come from, most promising first. */
  pumps: PumpSource[]
}

function isUnbounded(node: AST.Node): node is AST.Quantifier {
  return node.type === 'Quantifier' && node.max === Number.POSITIVE_INFINITY
}

function* descendants(node: AST.Node): Generator<AST.Node> {
  for (const child of childNodes(node)) {
    yield child
    yield* descendants(child)
  }
}

function alternativesOf(node: AST.Node): readonly AST.Alternative[] | null {
  switch (node.type) {
    case 'CapturingGroup':
    case 'Group':
      return node.alternatives
    default:
      return null
  }
}

function ambiguousAlternatives(node: AST.Node, facts: FactsApi): boolean {
  const alternatives = alternativesOf(node)
  if (!alternatives || alternatives.length < 2)
    return false
  for (let index = 1; index < alternatives.length; index++) {
    const first = facts.of(alternatives[index]!).first
    for (let other = 0; other < index; other++) {
      if (!isEmpty(intersect(facts.of(alternatives[other]!).first, first)))
        return true
    }
  }
  return false
}

/** Characters that can come after `start` inside one iteration of `stop`, including the start of the next iteration. */
function followSet(start: AST.Node, stop: AST.Quantifier, facts: FactsApi): CharSet {
  let result = noChar
  let current: AST.Node = start
  for (;;) {
    const parent = current.parent as AST.Node
    if (parent === stop) {
      result = union(result, facts.of(stop.element).first)
      return result
    }
    if (parent.type === 'Alternative') {
      const elements = parent.elements
      let index = 0
      while (index < elements.length && elements[index] !== current)
        index++
      for (let next = index + 1; next < elements.length; next++) {
        const element = elements[next]!
        result = union(result, facts.of(element).first)
        if (!facts.of(element).nullable)
          return result
      }
      current = parent
      continue
    }
    if (parent.type === 'Quantifier') {
      result = union(result, facts.of(parent.element).first)
      current = parent
      continue
    }
    current = parent
  }
}

/** A quantifier repeated inside a quantifier, or a quantified group with overlapping branches. */
function ambiguityInside(quantifier: AST.Quantifier, facts: FactsApi): { kind: CandidateKind, node: AST.Node } | null {
  const body = [
    quantifier.element,
    ...descendants(quantifier.element),
  ]
  for (const node of body) {
    if (isUnbounded(node) && facts.of(node.element).maxLength >= 1) {
      const after = followSet(node, quantifier, facts)
      if (!isEmpty(intersect(facts.consumed(node.element), after)))
        return { kind: 'nested', node }
    }
    if (ambiguousAlternatives(node, facts))
      return { kind: 'alternation', node }
  }
  return null
}

/** The characters a pump can use so that everything between two repeats still matches, or `null` when nothing can. */
function pumpChars(middle: readonly AST.Node[], shared: CharSet, facts: FactsApi): CharSet | null {
  let pump = shared
  for (const element of middle) {
    if (facts.of(element).nullable)
      continue
    pump = intersect(pump, facts.consumed(element))
    if (isEmpty(pump))
      return null
  }
  return pump
}

/** Two repeats in one sequence that can split the same run of characters between them. */
function sequenceCandidates(alternative: AST.Alternative, facts: FactsApi): Candidate[] {
  const found: Candidate[] = []
  const elements = alternative.elements
  for (let index = 0; index < elements.length; index++) {
    const left = elements[index]!
    if (!isUnbounded(left) || facts.of(left.element).maxLength === 0)
      continue
    const leftChars = facts.consumed(left.element)
    for (let next = index + 1; next < elements.length; next++) {
      const right = elements[next]!
      if (!isUnbounded(right) || facts.of(right.element).maxLength === 0)
        continue
      const rightChars = facts.consumed(right.element)
      const shared = intersect(leftChars, rightChars)
      if (isEmpty(shared))
        continue
      const pump = pumpChars(elements.slice(index + 1, next), shared, facts)
      if (!pump)
        continue
      found.push({
        kind: 'sequence',
        quantifier: left,
        from: left.start,
        to: right.end,
        pumps: [
          { set: pump, node: left.element },
          { set: shared, node: left.element },
          { set: leftChars, node: left.element },
          { set: rightChars, node: right.element },
        ],
      })
    }
  }
  return found
}

/**
 * Quantifiers that can backtrack badly, in source order.
 *
 * The scan is a filter, not a verdict: it only proposes parts of the pattern worth attacking, and the interpreter decides
 * whether an attack string built for one of them costs more than linear time.
 */
export function findCandidates(parsed: { nodes: readonly AST.Node[] }, facts: FactsApi, limit = 8): Candidate[] {
  const found: Candidate[] = []
  for (const node of parsed.nodes) {
    if (found.length >= limit)
      break
    if (node.type === 'Alternative') {
      found.push(...sequenceCandidates(node, facts))
      continue
    }
    if (!isUnbounded(node) || facts.of(node.element).maxLength === 0)
      continue
    const ambiguity = ambiguityInside(node, facts)
    if (!ambiguity)
      continue
    found.push({
      kind: ambiguity.kind,
      quantifier: node,
      from: node.start,
      to: node.end,
      pumps: [
        {
          set: facts.consumed(ambiguity.node),
          node: ambiguity.node,
        },
        {
          set: facts.consumed(node.element),
          node: node.element,
        },
      ],
    })
  }
  return found.slice(0, limit)
}

/**
 * Whether every attempt at the quantifier starts at offset 0, so retrying from a later position costs nothing.
 */
function startsAnchored(node: AST.Node, parsed: ParsedRegExp): boolean {
  let anchored = false
  for (let current: AST.Node | null | undefined = node; current && current.type !== 'Pattern'; current = current.parent) {
    if (current.type !== 'Alternative')
      continue
    const first = current.elements[0]
    if (first?.type === 'Assertion' && first.kind === 'start' && !parsed.flagsAt(first).multiline)
      anchored = true
  }
  return anchored
}

function insideLookaround(node: AST.Node): boolean {
  for (let current: AST.Node | null | undefined = node.parent; current && current.type !== 'Pattern'; current = current.parent) {
    if (current.type === 'Assertion' && (current.kind === 'lookahead' || current.kind === 'lookbehind'))
      return true
  }
  return false
}

/**
 * Unbounded quantifiers whose run every attempt has to scan, so a failing search repeats it from each later position.
 *
 * A sticky search only tries `lastIndex`. The interpreter decides whether the repetition costs anything: a run the rest of
 * the pattern accepts ends the search at the first attempt.
 */
export function findRetriesCandidates(
  parsed: ParsedRegExp,
  facts: FactsApi,
  limit = 8,
): Candidate[] {
  if (parsed.flags.sticky)
    return []
  const found: Candidate[] = []
  for (const node of parsed.nodes) {
    if (found.length >= limit)
      break
    if (!isUnbounded(node) || facts.of(node.element).maxLength === 0)
      continue
    if (insideLookaround(node) || startsAnchored(node, parsed))
      continue
    found.push({
      kind: 'retries',
      quantifier: node,
      from: node.start,
      to: node.end,
      pumps: [
        {
          set: facts.consumed(node.element),
          node: node.element,
        },
      ],
    })
  }
  return found
}
