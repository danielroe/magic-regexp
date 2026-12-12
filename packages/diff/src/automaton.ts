import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Interval, IntervalSet } from './intervals'
import type { SetNode } from './sets'

import { at, complement, merge, span } from './intervals'
import { propertyIntervals } from './properties'
import { all, and, digits, leaf, leaves, lineTerminators, minus, not, or, space, word } from './sets'

/** A zero-width condition on the characters either side of the current position. */
export interface Guard {
  kind: 'start' | 'end' | 'word'
  /** Whether `^` and `$` also match beside a line terminator. */
  multiline: boolean
  /** Whether `\b` decides word characters with the `i` flag in effect. */
  ignoreCase: boolean
  /** Whether the guard is `\B`. */
  negate: boolean
}

/** A state the pattern can move to without reading a character. */
export interface Epsilon {
  to: number
  guard: Guard | null
}

/** A state the pattern can move to by reading one character of the set. */
export interface Transition {
  to: number
  set: SetNode
}

/** A pattern as a nondeterministic automaton over its own code points or code units. */
export interface Automaton {
  /** Whether the pattern reads code points rather than code units. */
  unicode: boolean
  start: number
  accept: number
  epsilon: readonly (readonly Epsilon[])[]
  transitions: readonly Transition[]
  /** Ids of the transitions that leave each state. */
  outgoing: readonly (readonly number[])[]
  /** Every leaf set the transitions are built from. */
  sets: readonly IntervalSet[]
  /** Whether the pattern contains a word boundary assertion. */
  words: boolean
  /** Whether a word boundary in the pattern folds case. */
  foldsWords: boolean
}

/** A node the automaton can be built from, once the pattern is known to use only what the diff models. */
type Buildable
  = | AST.Pattern
    | AST.Alternative
    | AST.CapturingGroup
    | AST.Group
    | AST.Quantifier
    | AST.Character
    | AST.CharacterClass
    | AST.ExpressionCharacterClass
    | AST.CharacterSet
    | AST.Assertion

const modelled: ReadonlySet<AST.Node['type']> = new Set<AST.Node['type']>([
  'Alternative',
  'Assertion',
  'CapturingGroup',
  'Character',
  'CharacterClass',
  'CharacterClassRange',
  'CharacterSet',
  'ClassIntersection',
  'ClassStringDisjunction',
  'ClassSubtraction',
  'ExpressionCharacterClass',
  'Group',
  'ModifierFlags',
  'Modifiers',
  'Pattern',
  'Quantifier',
  'StringAlternative',
])

const escapes = { digit: digits, space, word } as const

/** Why the diff cannot compare this node, or `null` when it can. */
export function reasonFor(node: AST.Node): string | null {
  if (node.type === 'Backreference')
    return 'backreferences are outside what the diff can compare'
  if (node.type === 'CharacterSet' && node.kind === 'property' && node.strings)
    return 'properties of strings are outside what the diff can compare'
  if (node.type === 'ClassStringDisjunction' && node.alternatives.some(alternative => alternative.elements.length !== 1))
    return 'class strings that are not exactly one character are outside what the diff can compare'
  if (node.type === 'Assertion' && (node.kind === 'lookahead' || node.kind === 'lookbehind'))
    return 'lookarounds are outside what the diff can compare'
  if (!modelled.has(node.type))
    return 'the pattern uses syntax the diff does not model'
  return null
}

/** The deepest nesting the traversals below can walk without exhausting the stack. */
const MAX_DEPTH = 1000

/** Why the diff cannot compare the pattern at all, or `null` when it can. */
export function unsupportedReason(parsed: ParsedRegExp): string | null {
  const unicode = parsed.flags.unicode || parsed.flags.unicodeSets
  const depths = new Map<AST.Node, number>()
  let deepest = 0
  for (const node of parsed.nodes) {
    const depth = node.type === 'Pattern'
      ? 0
      : (depths.get(node.parent as AST.Node) as number) + 1
    depths.set(node, depth)
    deepest = Math.max(deepest, depth)
    if (unicode && node.type === 'Assertion' && node.kind === 'word')
      return 'word boundaries in unicode mode are outside what the diff can compare'
    if (node.type === 'ClassStringDisjunction' && parsed.flagsAt(node).ignoreCase)
      return 'class strings under the i flag are outside what the diff can compare'
    const reason = reasonFor(node)
    if (reason)
      return reason
  }
  return deepest > MAX_DEPTH
    ? 'the patterns are too large to compare'
    : null
}

/**
 * Build the automaton for a pattern that `unsupportedReason` accepted, or `null` when it needs more states than `limit`.
 *
 * @throws {Error} when the pattern holds a node the automaton does not model, which the caller is expected to have refused.
 */
export function toAutomaton(parsed: ParsedRegExp, limit: number): Automaton | null {
  const unicode = parsed.flags.unicode || parsed.flags.unicodeSets
  const max = unicode ? 0x10FFFF : 0xFFFF
  const builder = new Builder(Math.max(1, limit))
  const boundaries = parsed.nodes.filter(node => node.type === 'Assertion' && node.kind === 'word')
  const start = builder.state()
  const entry = builder.state()
  const exit = builder.state()
  const accept = builder.state()

  builder.link(start, entry)
  if (!parsed.flags.sticky)
    builder.connect(start, start, leaf(all(max), false))
  builder.link(exit, accept)
  builder.connect(accept, accept, leaf(all(max), false))
  build(parsed.pattern, entry, exit)
  if (builder.overflow)
    return null
  return {
    unicode,
    start,
    accept,
    epsilon: builder.epsilon,
    transitions: builder.transitions,
    outgoing: builder.outgoing,
    sets: builder.sets,
    words: boundaries.length > 0,
    foldsWords: boundaries.some(node => parsed.flagsAt(node).ignoreCase),
  }

  function build(node: Buildable, from: number, to: number): void {
    if (builder.overflow)
      return
    if (node.type === 'Pattern' || node.type === 'CapturingGroup' || node.type === 'Group') {
      for (const alternative of node.alternatives) build(alternative, from, to)
      return
    }
    if (node.type === 'Alternative') {
      let current = from
      for (let index = 0; index < node.elements.length; index++) {
        const next = index === node.elements.length - 1
          ? to
          : builder.state()
        build(node.elements[index] as Buildable, current, next)
        current = next
      }
      if (node.elements.length === 0)
        builder.link(from, to)
      return
    }
    if (node.type === 'Quantifier') {
      let current = from
      for (let count = 0; count < node.min && !builder.overflow; count++) {
        const next = builder.state()
        build(node.element as Buildable, current, next)
        current = next
      }
      if (node.max === Number.POSITIVE_INFINITY) {
        const head = builder.state()
        const body = builder.state()
        builder.link(current, head)
        builder.link(head, to)
        builder.link(head, body)
        build(node.element as Buildable, body, head)
      }
      else {
        for (let count = node.min; count < node.max && !builder.overflow; count++) {
          builder.link(current, to)
          const next = builder.state()
          build(node.element as Buildable, current, next)
          current = next
        }
        builder.link(current, to)
      }
      return
    }
    if (node.type === 'Character')
      return builder.connect(from, to, leaf(span(node.value), parsed.flagsAt(node).ignoreCase))
    if (node.type === 'CharacterClass' || node.type === 'ExpressionCharacterClass')
      return builder.connect(from, to, classSet(node))
    if (node.type === 'CharacterSet')
      return builder.connect(from, to, escapeSet(node))
    if (node.kind === 'lookahead' || node.kind === 'lookbehind')
      throw new Error('the diff compiled an assertion it should have refused')
    const flags = parsed.flagsAt(node)
    builder.link(from, to, {
      kind: node.kind,
      multiline: flags.multiline,
      ignoreCase: flags.ignoreCase,
      negate: node.kind === 'word'
        ? node.negate
        : false,
    })
  }

  function escapeSet(node: AST.CharacterSet): SetNode {
    if (node.kind === 'any') {
      return leaf(parsed.flagsAt(node).dotAll
        ? all(max)
        : complement(lineTerminators, max), false)
    }
    if (node.kind === 'property') {
      if (node.strings)
        throw new Error('properties of strings are outside what the diff models')
      return leaf(propertyIntervals(node.raw, parsed.flags.unicodeSets, parsed.flagsAt(node).ignoreCase), false)
    }
    const base = leaf(escapes[node.kind](), parsed.flagsAt(node).ignoreCase)
    return node.negate
      ? not(base)
      : base
  }

  function classSet(node: AST.CharacterClass | AST.ExpressionCharacterClass): SetNode {
    if (node.type === 'ExpressionCharacterClass') {
      const inner = operandSet(node.expression)
      return node.negate
        ? not(inner)
        : inner
    }
    const combined = orAll(collapse(node.elements.map(element => elementSet(element)))) ?? leaf([], false)
    return node.negate
      ? not(combined)
      : combined
  }

  function operandSet(node: AST.ClassSetOperand | AST.ClassIntersection | AST.ClassSubtraction): SetNode {
    if (node.type === 'ClassIntersection')
      return and(operandSet(node.left), operandSet(node.right))
    if (node.type === 'ClassSubtraction')
      return minus(operandSet(node.left), operandSet(node.right))
    return elementSet(node)
  }

  function elementSet(node: AST.CharacterClassElement | AST.ClassSetOperand): SetNode {
    if (node.type === 'Character')
      return leaf(span(node.value), parsed.flagsAt(node).ignoreCase)
    if (node.type === 'CharacterClassRange')
      return leaf(span(node.min.value, node.max.value), parsed.flagsAt(node).ignoreCase)
    if (node.type === 'CharacterSet')
      return escapeSet(node)
    if (node.type === 'ClassStringDisjunction') {
      const values: Interval[] = []
      for (const alternative of node.alternatives) {
        for (const element of alternative.elements)
          values.push(at(element.value))
      }
      return leaf(merge(values), false)
    }
    return classSet(node)
  }
}

/**
 * One leaf for each run of leaves in the class: folding a union is folding each of its parts, and one set costs one test where a
 * tree costs one per leaf.
 */
function collapse(nodes: readonly SetNode[]): SetNode[] {
  const out: SetNode[] = []
  let values: Interval[] = []
  let ignoreCase = false
  function flush(): void {
    if (values.length > 0) {
      out.push(leaf(merge(values), ignoreCase))
      values = []
    }
  }
  for (const node of nodes) {
    if (node.kind === 'leaf') {
      if (node.ignoreCase !== ignoreCase)
        flush()
      ignoreCase = node.ignoreCase
      values.push(...node.set)
    }
    else {
      flush()
      out.push(node)
    }
  }
  flush()
  return out
}

/** One node for the union of all of them, paired up so that a long class does not make a tree as deep as its source. */
function orAll(nodes: readonly SetNode[]): SetNode | null {
  if (nodes.length === 0)
    return null
  let layer = [...nodes]
  while (layer.length > 1) {
    const next: SetNode[] = []
    for (let index = 0; index < layer.length; index += 2) {
      next.push(index + 1 < layer.length
        ? or(layer[index], layer[index + 1])
        : layer[index])
    }
    layer = next
  }
  return layer[0]
}

class Builder {
  readonly epsilon: Epsilon[][] = []
  readonly transitions: Transition[] = []
  readonly outgoing: number[][] = []
  readonly sets: IntervalSet[] = []
  overflow = false

  constructor(readonly limit: number) {}

  state(): number {
    if (this.epsilon.length >= this.limit) {
      this.overflow = true
      return 0
    }
    this.epsilon.push([])
    this.outgoing.push([])
    return this.epsilon.length - 1
  }

  link(from: number, to: number, guard: Guard | null = null): void {
    this.epsilon[from].push({ to, guard })
  }

  connect(from: number, to: number, set: SetNode): void {
    this.transitions.push({ to, set })
    this.outgoing[from].push(this.transitions.length - 1)
    leaves(set, this.sets)
  }
}
