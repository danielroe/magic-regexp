import type { AST } from '@eslint-community/regexpp'
import type { Feature } from './features'
import type { ParsedRegExp } from './parse'

/** Features the interpreter implements. A pattern using anything else does not compile. */
export const supportedFeatures: ReadonlySet<Feature> = new Set<Feature>([
  'literal',
  'alternation',
  'group',
  'quantifier',
  'lazy',
  'flag-d',
  'flag-g',
  'flag-m',
  'flag-s',
  'flag-y',
])

export class UnsupportedError extends Error {
  constructor(public readonly features: readonly Feature[]) {
    super(`Unsupported regular expression features: ${features.join(', ')}`)
    this.name = 'UnsupportedError'
  }
}

/**
 * Instructions are variable-length runs of `Int32` words, opcode first. Operands, in order:
 *
 * - `char node value scope`: match one UTF-16 code unit. `scope` is the offset of the `repHead` of the innermost enclosing
 *   quantifier, or `-1`. A failure where an iteration beyond `min` of an enclosing quantifier began is marked optional
 * - `split node target`: create a choice point owned by `node` that resumes at `target`, then continue
 * - `jump target`
 * - `alt node`: emit `alt`
 * - `repInit reg`: zero the iteration counter
 * - `repHead node reg min max greedy exit scope`: iterate, leave, or create a choice point between the two
 * - `iter node reg`: emit `iter` and remember where the iteration started in `reg + 1`
 * - `repTail node reg min head`: fail an empty optional iteration, else count it and return to `head`
 * - `exit node reg`: emit `exit`
 * - `accept`
 */
export const Op = {
  char: 0,
  split: 1,
  jump: 2,
  alt: 3,
  repInit: 4,
  repHead: 5,
  iter: 6,
  repTail: 7,
  exit: 8,
  accept: 9,
} as const

/** Counts at or above this are treated as unbounded. No input is long enough to tell the difference. */
export const UNBOUNDED = 0x7FFFFFFF

export interface Program {
  parsed: ParsedRegExp
  code: Int32Array
  /** Number of registers the code uses. Each quantifier owns two: iteration count and iteration start. */
  registers: number
}

/**
 * @throws {UnsupportedError} when the pattern uses a feature outside `supportedFeatures`.
 */
export function compile(parsed: ParsedRegExp): Program {
  const unsupported = [...parsed.features].filter(feature => !supportedFeatures.has(feature))
  if (unsupported.length)
    throw new UnsupportedError(unsupported.sort())

  const code: number[] = []
  let scope = -1
  let registers = 0
  const id = (node: AST.Node) => parsed.ids.get(node)!

  function disjunction(owner: AST.Node, alternatives: readonly AST.Alternative[]) {
    if (alternatives.length === 1)
      return sequence(alternatives[0]!)
    const jumps: number[] = []
    alternatives.forEach((alternative, index) => {
      const last = index === alternatives.length - 1
      let split = -1
      if (!last) {
        code.push(Op.split, id(owner), 0)
        split = code.length - 1
      }
      code.push(Op.alt, id(alternative))
      sequence(alternative)
      if (!last) {
        code.push(Op.jump, 0)
        jumps.push(code.length - 1)
        code[split] = code.length
      }
    })
    for (const jump of jumps)
      code[jump] = code.length
  }

  function sequence(alternative: AST.Alternative) {
    for (const element of alternative.elements)
      term(element)
  }

  function term(node: AST.Element) {
    switch (node.type) {
      case 'Character':
        code.push(Op.char, id(node), node.value, scope)
        break
      case 'Group':
        disjunction(node, node.alternatives)
        break
      case 'Quantifier': {
        const reg = registers
        registers += 2
        const min = Math.min(node.min, UNBOUNDED)
        const max = Math.min(node.max, UNBOUNDED)
        code.push(Op.repInit, reg)
        const head = code.length
        code.push(Op.repHead, id(node), reg, min, max, node.greedy ? 1 : 0, 0, scope)
        const exit = code.length - 2
        code.push(Op.iter, id(node), reg)
        const outer = scope
        scope = head
        term(node.element)
        scope = outer
        code.push(Op.repTail, id(node), reg, min, head)
        code[exit] = code.length
        code.push(Op.exit, id(node), reg)
        break
      }
      default:
        throw new Error(`No compiler for ${node.type}`)
    }
  }

  disjunction(parsed.pattern, parsed.pattern.alternatives)
  code.push(Op.accept)
  return {
    parsed,
    code: Int32Array.from(code),
    registers,
  }
}
