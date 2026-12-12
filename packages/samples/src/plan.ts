import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'

/** One thing a sample is free to vary: which alternative an alternation takes, or how often a quantifier repeats. */
export interface Axis {
  /** Node id of the alternation or quantifier. */
  node: number
  kind: 'alternative' | 'count'
  /** Values the axis allows, the plainest first. */
  values: number[]
}

/** A value a generated string takes on one axis. */
export interface Choice {
  kind: 'alternative' | 'count'
  node: number
  value: number
}

/** The values one string takes on the axes it departs from. */
export interface Plan {
  /** Alternative index per alternation node id. */
  alternatives: Map<number, number>
  /** Iteration count per quantifier node id. */
  counts: Map<number, number>
}

/** Most plans one pattern is tried with, so that a wide pattern does not cost unbounded work. */
const MAX_PLANS = 48

/** The axes of `parsed` that offer a choice at all. */
export function axes(parsed: ParsedRegExp): Axis[] {
  const list: Axis[] = []
  for (const node of parsed.nodes) {
    if (node.type === 'Quantifier') {
      const values = countValues(node)
      if (values.length > 0) {
        list.push({
          node: parsed.ids.get(node)!,
          kind: 'count',
          values,
        })
      }
    }
    else if (isAlternation(node) && node.alternatives.length > 1) {
      list.push({
        node: parsed.ids.get(node)!,
        kind: 'alternative',
        values: node.alternatives.map((_, index) => index),
      })
    }
  }
  return list
}

/** Plans to generate strings from: the plainest one, then every diagonal of the axes, then every axis set in turn. */
export function plans(list: readonly Axis[]): Plan[] {
  const result: Plan[] = [
    blank(),
  ]
  const keys = new Set([
    planKey(result[0]!),
  ])

  function add(plan: Plan) {
    const key = planKey(plan)
    if (keys.has(key))
      return
    keys.add(key)
    result.push(plan)
  }

  const width = list.reduce((most, axis) => Math.max(most, axis.values.length), 0)
  for (let index = 1; index < width && result.length < MAX_PLANS; index++) {
    const plan = blank()
    for (const axis of list)
      set(plan, axis, axis.values[index % axis.values.length]!)
    add(plan)
  }

  for (const axis of list) {
    for (const value of axis.values) {
      if (result.length === MAX_PLANS)
        break
      const plan = blank()
      set(plan, axis, value)
      add(plan)
    }
    if (result.length === MAX_PLANS)
      break
  }

  return result
}

function blank(): Plan {
  return {
    alternatives: new Map(),
    counts: new Map(),
  }
}

function set(plan: Plan, axis: Axis, value: number) {
  const target = axis.kind === 'alternative'
    ? plan.alternatives
    : plan.counts
  target.set(axis.node, value)
}

function planKey(plan: Plan): string {
  const entries = [
    ...plan.alternatives,
    ...plan.counts,
  ].map(([node, value]) => `${node}=${value}`)
  return entries.sort().join(',')
}

/** Iterations of a quantifier when the plan says nothing: the fewest it needs, and one when it may take none. */
export function plainCount(node: AST.Quantifier): number {
  if (node.min > 0)
    return node.min
  return node.max === 0
    ? 0
    : 1
}

/** The iteration counts worth trying for a quantifier: the fewest, one more, and the most, less the plainest. */
function countValues(node: AST.Quantifier): number[] {
  const most = node.max === Infinity
    ? node.min + 3
    : node.max
  const plain = plainCount(node)
  return [
    ...new Set([node.min, node.min + 1, most]),
  ]
    .filter(value => value >= node.min && value <= node.max && value !== plain)
    .sort((a, b) => a - b)
}

function isAlternation(node: AST.Node): node is AST.Pattern | AST.Group | AST.CapturingGroup | AST.LookaroundAssertion {
  return node.type === 'Pattern'
    || node.type === 'Group'
    || node.type === 'CapturingGroup'
    || (node.type === 'Assertion' && (node.kind === 'lookahead' || node.kind === 'lookbehind'))
}
