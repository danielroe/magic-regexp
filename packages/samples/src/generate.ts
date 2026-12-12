import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp, Program } from '@magic-regexp/engine'
import type { Choice, Plan } from './plan'
import type { Writer } from './writer'

import { plainCount } from './plan'
import { createWriter } from './writer'

/** What {@link generate} needs to read a pattern. */
export interface Context {
  parsed: ParsedRegExp
  program: Program
  /** A text the set at this node accepts, its neighbour to avoid first, or `undefined` when none is known. */
  pick: (node: AST.CharacterSet | AST.CharacterClass | AST.ExpressionCharacterClass, avoid?: string) => string | undefined
}

export interface Generated {
  text: string
  /** The axes the plan moved off their plainest value. */
  choices: Choice[]
  /** Ids of the nodes the text exercises, ascending. */
  nodes: number[]
}

/** Most quantifier iterations one string may run, so that a quantifier over an empty element is given up on rather than run billions of times. */
const MAX_ITERATIONS = 10_000

interface Run {
  plan: Plan
  maxLength: number
  captures: Map<number, string>
  nodes: Set<number>
  choices: Choice[]
  /** Iterations of quantifiers entered so far, which moves an alternation on to its next alternative. */
  shift: number
  /** Quantifier iterations run so far, and whether that has passed {@link MAX_ITERATIONS}. */
  iterations: number
  over: boolean
}

/**
 * Builds one string the way a match walks the pattern, or `null` when the pieces disagree or the text grows past
 * `maxLength`.
 */
export function generate(context: Context, plan: Plan, maxLength: number): Generated | null {
  const writer = createWriter(maxLength)
  const run: Run = {
    plan,
    maxLength,
    captures: new Map(),
    nodes: new Set(),
    choices: [],
    shift: 0,
    iterations: 0,
    over: false,
  }
  alternates(context, run, writer, context.parsed.pattern)
  const text = writer.text()
  return text === null || run.over
    ? null
    : {
        text,
        choices: run.choices,
        nodes: [...run.nodes].sort((a, b) => a - b),
      }
}

function alternates(
  context: Context,
  run: Run,
  writer: Writer,
  node: AST.Pattern | AST.Group | AST.CapturingGroup | AST.LookaroundAssertion,
): void {
  const nodeId = context.parsed.ids.get(node)!
  const planned = run.plan.alternatives.get(nodeId)
  const index = planned === undefined
    ? 0
    : (planned + run.shift) % node.alternatives.length
  const chosen = node.alternatives[index]!
  if (planned !== undefined) {
    run.choices.push({ kind: 'alternative', node: nodeId, value: index })
    run.nodes.add(nodeId)
    run.nodes.add(context.parsed.ids.get(chosen)!)
  }
  elements(context, run, writer, chosen)
}

function elements(context: Context, run: Run, writer: Writer, alternative: AST.Alternative): void {
  for (const element of alternative.elements)
    writeElement(context, run, writer, element)
}

function writeElement(context: Context, run: Run, writer: Writer, node: AST.Element): void {
  if (writer.failed())
    return
  switch (node.type) {
    case 'Character':
      writer.write(String.fromCodePoint(node.value))
      run.nodes.add(context.parsed.ids.get(node)!)
      break
    case 'CharacterSet':
    case 'CharacterClass':
    case 'ExpressionCharacterClass':
      writer.write(context.pick(node, writer.last()) ?? '')
      run.nodes.add(context.parsed.ids.get(node)!)
      break
    case 'Backreference':
      writer.write(reference(context, run, node))
      run.nodes.add(context.parsed.ids.get(node)!)
      break
    case 'Group':
    case 'CapturingGroup': {
      const start = writer.cursor()
      alternates(context, run, writer, node)
      run.nodes.add(context.parsed.ids.get(node)!)
      if (node.type === 'CapturingGroup')
        run.captures.set(captureNumber(context, node), writer.slice(start, writer.cursor()))
      break
    }
    case 'Quantifier': {
      const nodeId = context.parsed.ids.get(node)!
      const planned = run.plan.counts.get(nodeId)
      const count = planned ?? plainCount(node)
      if (planned !== undefined)
        run.choices.push({ kind: 'count', node: nodeId, value: count })
      if (count > 0)
        run.nodes.add(nodeId)
      const shift = run.shift
      for (let index = 0; index < count; index++) {
        if (++run.iterations > MAX_ITERATIONS) {
          run.over = true
          break
        }
        run.shift = shift + index
        writeElement(context, run, writer, node.element)
      }
      run.shift = shift
      break
    }
    case 'Assertion':
      assertion(context, run, writer, node)
      break
  }
}

function assertion(context: Context, run: Run, writer: Writer, node: AST.Assertion): void {
  run.nodes.add(context.parsed.ids.get(node)!)
  if (node.kind !== 'lookahead' && node.kind !== 'lookbehind')
    return
  if (node.negate)
    return

  const inner = createWriter(run.maxLength)
  alternates(context, run, inner, node)
  const text = inner.text()
  if (text === null)
    writer.fail()
  else if (node.kind === 'lookahead')
    writer.ahead(text)
  else
    writer.behind(text)
}

/** The text the group a backreference names holds, or the empty string while it holds nothing. */
function reference(context: Context, run: Run, node: AST.Backreference): string {
  const groups = node.ambiguous
    ? node.resolved
    : [node.resolved]
  for (let index = groups.length - 1; index >= 0; index--) {
    const text = run.captures.get(captureNumber(context, groups[index]!))
    if (text !== undefined)
      return text
  }
  return ''
}

function captureNumber(context: Context, group: AST.CapturingGroup): number {
  return context.parsed.groups.indexOf(group) + 1
}
