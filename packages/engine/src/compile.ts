import type { AST } from '@eslint-community/regexpp'
import type { Feature } from './features'
import type { EffectiveFlags, ParsedRegExp } from './parse'

import { createCaseFolder } from './fold'

/** Features the interpreter implements. A pattern using anything else does not compile. */
export const supportedFeatures: ReadonlySet<Feature> = new Set<Feature>([
  'literal',
  'alternation',
  'group',
  'quantifier',
  'lazy',
  'capture',
  'named-capture',
  'duplicate-named-capture',
  'backreference',
  'named-backreference',
  'dot',
  'class-escape',
  'class',
  'anchor',
  'word-boundary',
  'lookahead',
  'lookbehind',
  'property',
  'modifiers',
  'flag-d',
  'flag-g',
  'flag-i',
  'flag-m',
  'flag-s',
  'flag-u',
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
 * - `char node value scope direction`: match one character. `scope` is the offset of the `repHead` of the innermost
 *   enclosing quantifier, or `-1`. A failure where an iteration beyond `min` of an enclosing quantifier began is marked
 *   optional
 * - `set node scope direction`: match one character that `sets[node]` accepts. Same operands and failure as `char`. A literal
 *   the `i` flag folds is a `set` as well
 * - `assert node test scope multiline fold`: emit `match` or `fail` for an assertion. `test` is an `Assert`: the position is
 *   checked without consuming input, in either direction. `multiline` is the flag in effect for `^` and `$`, `fold` the one in
 *   effect for `\b` and `\B`
 * - `backref node scope direction fold count group...`: emit `ref` for the first group in `group...` that is set, `0` when none
 *   is, then match the text that group holds, folding case when `fold` is 1. An unset group matches the empty string. Same
 *   operands and failure as `char`
 * - `split node target`: create a choice point owned by `node` that resumes at `target`, then continue
 * - `jump target`
 * - `alt node`: emit `alt`
 * - `open reg`: remember the position the current capturing group opened at
 * - `close node group reg`: emit `capture`, then write the group's start and end from the `open` register and `pos`
 * - `repInit reg`: zero the iteration counter
 * - `repHead node reg min max greedy exit scope`: iterate, leave, or create a choice point between the two
 * - `iter node reg first last`: emit `iter`, remember where the iteration started in `reg + 1`, and unset the captures of
 *   groups `first` to `last - 1`, the ones that start and end inside the quantified element
 * - `repTail node reg min head`: fail an empty optional iteration, else count it and return to `head`
 * - `exit node reg`: emit `exit`
 * - `look node negate target scope`: emit `look` and enter the body of the lookaround `node`. The choice point taken while the
 *   body runs is owned by `node` and resumes at `target`, where the body has run out of alternatives. `scope` is the scope a
 *   failure of the assertion is marked optional by
 * - `lookEnd node negate`: the body of the lookaround `node` matched. A positive lookaround drops the choice points its body
 *   made and keeps its captures, a negative one drops both and fails with reason `negated`
 * - `accept`
 *
 * `direction` is a `Direction`: a `forward` atom reads the character at `pos` and moves right, a `backward` one reads the
 * character before `pos` and moves left, which is how the body of a lookbehind is matched. A character is a code point in
 * unicode mode and a UTF-16 code unit otherwise.
 */
export const Op = {
  char: 0,
  split: 1,
  jump: 2,
  alt: 3,
  open: 4,
  close: 5,
  repInit: 6,
  repHead: 7,
  iter: 8,
  repTail: 9,
  exit: 10,
  accept: 11,
  set: 12,
  backref: 13,
  look: 14,
  lookEnd: 15,
  assert: 16,
} as const

/** The position test of an `assert` instruction. */
export const Assert = {
  start: 0,
  end: 1,
  word: 2,
  notWord: 3,
} as const

/** The direction an atom matches in, which is `backward` for everything in the body of a lookbehind. */
export const Direction = {
  forward: 0,
  backward: 1,
} as const

/** Counts at or above this are treated as unbounded. No input is long enough to tell the difference. */
export const UNBOUNDED = 0x7FFFFFFF

/** One direct member of a bracketed class: a character, a range or a class escape. */
export interface SetMember {
  /** Node id of the member. */
  node: number
  /** Whether the character belongs to the member. */
  has: (codePoint: number) => boolean
}

/**
 * Membership of one set atom. A character either belongs or it does not; the answer comes from the host `RegExp` for that atom
 * rather than from character tables in this package.
 */
export interface SetMatcher {
  has: (codePoint: number) => boolean
  /** Direct members of a bracketed class, in source order, so that coverage can credit each one separately. Empty for `.` and class escapes. */
  members: readonly SetMember[]
}

export interface Program {
  parsed: ParsedRegExp
  code: Int32Array
  /** Whether atoms read a code point instead of a UTF-16 code unit: the `u` or `v` flag. */
  unicode: boolean
  /** How to test membership for the set atom at each node id, including literals the `i` flag folds. `undefined` for every other node. */
  sets: readonly (SetMatcher | undefined)[]
  /** Whether a code unit is a word character, as `\w` and `\b` decide it with or without the `i` flag in effect. */
  isWord: (unit: number, ignoreCase: boolean) => boolean
  /** Whether two characters fold to the same one under the `i` flag, for the nodes that have it in effect. */
  sameCharacter: (a: number, b: number) => boolean
  /**
   * Number of registers the code uses. Group `g` of `parsed.groups` owns capture registers `2 * g` and `2 * g + 1`, holding the
   * offsets it spans and `-1` while it has not matched. Register pair `0` is the whole match, written when the call succeeds.
   * Each capturing group owns one more (the position it opened at) and each quantifier two (iteration count and start).
   */
  registers: number
}

/**
 * @throws {UnsupportedError} when the pattern uses a feature outside `supportedFeatures`.
 */
export function compile(parsed: ParsedRegExp): Program {
  const unsupported = [...parsed.features].filter(feature => !supportedFeatures.has(feature))
  if (unsupported.length)
    throw new UnsupportedError(unsupported.sort())

  const unicode = parsed.flags.unicode || parsed.flags.unicodeSets
  const code: number[] = []
  const sets: (SetMatcher | undefined)[] = Array.from({ length: parsed.nodes.length })
  const sameCharacter = createCaseFolder(unicode)
  let scope = -1
  let backward = false
  let registers = 2 * (parsed.groups.length + 1)
  const id = (node: AST.Node) => parsed.ids.get(node)!
  const flagsAt = (node: AST.Node) => parsed.flagsAt(node)
  const captureNumber = new Map<AST.CapturingGroup, number>()
  parsed.groups.forEach((group, index) => captureNumber.set(group, index + 1))

  function leafFlags(flags: EffectiveFlags): string {
    return `${unicode ? 'u' : ''}${flags.multiline ? 'm' : ''}${flags.dotAll ? 's' : ''}${flags.ignoreCase ? 'i' : ''}`
  }

  /** Capture numbers of the groups that start and end inside `node`, as `[first, end)` with both `0` when there are none. */
  function capturesWithin(node: AST.Node): [number, number] {
    let first = 0
    let end = 0
    for (let index = 0; index < parsed.groups.length; index++) {
      const group = parsed.groups[index]!
      if (group.start < node.start || group.end > node.end)
        continue
      if (first === 0)
        first = index + 1
      end = index + 2
    }
    return [first, end]
  }

  function leafTest(source: string, flags: EffectiveFlags): (codePoint: number) => boolean {
    const regexp = new RegExp(`^(?:${source})$`, leafFlags(flags))
    const cache = new Map<number, boolean>()
    return (codePoint) => {
      let accepted = cache.get(codePoint)
      if (accepted === undefined)
        cache.set(codePoint, accepted = regexp.test(String.fromCodePoint(codePoint)))
      return accepted
    }
  }

  /**
   * Whether a character belongs to a class member that is a character or a range. Under `i` a range accepts the characters
   * whose canonical form lies between the canonical forms of its bounds, an ordered comparison that folding classes do not
   * express.
   */
  function memberTest(node: AST.Character | AST.CharacterClassRange): (unit: number) => boolean {
    const flags = flagsAt(node)
    if (node.type === 'Character') {
      return flags.ignoreCase
        ? unit => sameCharacter(node.value, unit)
        : unit => unit === node.value
    }
    if (flags.ignoreCase)
      return leafTest(`[${node.raw}]`, flags)
    return unit => unit >= node.min.value && unit <= node.max.value
  }

  function setMember(node: AST.CharacterClassElement): SetMember {
    const nodeId = id(node)
    switch (node.type) {
      case 'CharacterSet':
        return {
          node: nodeId,
          has: leafTest(node.raw, flagsAt(node)),
        }
      case 'Character':
      case 'CharacterClassRange':
        return {
          node: nodeId,
          has: memberTest(node),
        }
      default:
        throw new Error(`No set member for ${node.type}`)
    }
  }

  function compileSet(node: AST.CharacterSet | AST.CharacterClass) {
    if (node.type === 'CharacterSet') {
      sets[id(node)] = {
        has: leafTest(node.raw, flagsAt(node)),
        members: [],
      }
      return
    }
    const members = node.elements.map(element => setMember(element))
    sets[id(node)] = {
      has: unit => members.some(member => member.has(unit)) !== node.negate,
      members,
    }
  }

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
    const elements = backward
      ? [...alternative.elements].reverse()
      : alternative.elements
    for (const element of elements)
      term(element)
  }

  function term(node: AST.Element) {
    const direction = backward
      ? Direction.backward
      : Direction.forward
    switch (node.type) {
      case 'Character':
        if (!flagsAt(node).ignoreCase) {
          code.push(Op.char, id(node), node.value, scope, direction)
          break
        }
        sets[id(node)] = {
          has: unit => sameCharacter(node.value, unit),
          members: [],
        }
        code.push(Op.set, id(node), scope, direction)
        break
      case 'CharacterSet':
      case 'CharacterClass':
        compileSet(node)
        code.push(Op.set, id(node), scope, direction)
        break
      case 'Backreference': {
        const candidates = node.ambiguous
          ? node.resolved
          : [node.resolved]
        const flags = flagsAt(node)
        code.push(
          Op.backref,
          id(node),
          scope,
          direction,
          flags.ignoreCase ? 1 : 0,
          candidates.length,
          ...candidates.map(group => captureNumber.get(group)!),
        )
        break
      }
      case 'Assertion': {
        if (node.kind !== 'lookahead' && node.kind !== 'lookbehind') {
          const flags = flagsAt(node)
          const multiline = flags.multiline ? 1 : 0
          const fold = flags.ignoreCase ? 1 : 0
          let test: number = Assert.start
          if (node.kind === 'word')
            test = node.negate ? Assert.notWord : Assert.word
          else if (node.kind === 'end')
            test = Assert.end
          code.push(Op.assert, id(node), test, scope, multiline, fold)
          break
        }
        const negate = node.negate ? 1 : 0
        code.push(Op.look, id(node), negate, 0, scope)
        const target = code.length - 2
        const outerBackward = backward
        const outerScope = scope
        backward = node.kind === 'lookbehind'
        scope = -1
        disjunction(node, node.alternatives)
        backward = outerBackward
        scope = outerScope
        code.push(Op.lookEnd, id(node), negate)
        code[target] = code.length
        break
      }
      case 'Group':
        disjunction(node, node.alternatives)
        break
      case 'CapturingGroup': {
        const temp = registers++
        code.push(Op.open, temp)
        disjunction(node, node.alternatives)
        code.push(Op.close, id(node), captureNumber.get(node)!, temp)
        break
      }
      case 'Quantifier': {
        const reg = registers
        registers += 2
        const min = Math.min(node.min, UNBOUNDED)
        const max = Math.min(node.max, UNBOUNDED)
        code.push(Op.repInit, reg)
        const head = code.length
        code.push(Op.repHead, id(node), reg, min, max, node.greedy ? 1 : 0, 0, scope)
        const exit = code.length - 2
        code.push(Op.iter, id(node), reg, ...capturesWithin(node.element))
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
  const plain: EffectiveFlags = { ignoreCase: false, multiline: false, dotAll: false }
  const word = leafTest('\\w', plain)
  const foldedWord = leafTest('\\w', { ...plain, ignoreCase: true })
  return {
    parsed,
    code: Int32Array.from(code),
    unicode,
    registers,
    sets,
    isWord: (unit, ignoreCase) => (ignoreCase ? foldedWord : word)(unit),
    sameCharacter,
  }
}
