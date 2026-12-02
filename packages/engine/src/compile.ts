import type { AST } from '@eslint-community/regexpp'
import type { Feature } from './features'
import type { EffectiveFlags, ParsedRegExp } from './parse'

import { characterWidth, escapeCodePoint } from './characters'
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
  'class-nested',
  'class-set-operation',
  'class-string',
  'flag-d',
  'flag-g',
  'flag-i',
  'flag-m',
  'flag-s',
  'flag-u',
  'flag-v',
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
 * - `setStrings node scope direction reg`: ask the host for the length of the longest text of `sets[node]` at the position,
 *   store it in `reg` and fall through to `setShorter`. Same operands and failure as `char`
 * - `setShorter node scope direction reg`: take the length in `reg`, walk down to the longest one the set accepts at the
 *   position, and match that much. A choice point owned by `node` resumes here with the next length shorter. Same operands and
 *   failure as `char`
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
  setStrings: 17,
  setShorter: 18,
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

/** One direct member of a bracketed class: a character, a range, a nested class, or one alternative of a `\q{}`. */
export interface SetMember {
  /** Node id of the member. */
  node: number
  /** Whether the whole of `text` belongs to the member. */
  has: (text: string) => boolean
}

/**
 * Membership of one set atom. Whether a text belongs to it comes from the host `RegExp` for that atom rather than from character
 * tables in this package, and so does the set algebra of a `v` class.
 */
export interface SetMatcher {
  /** Whether one character belongs to the set. */
  has: (codePoint: number) => boolean
  /**
   * Bitmap of the ASCII code points `has` accepts: one bit per code point in the first four words, `1` in the fifth once they
   * have been filled. Filled on the first query for an ASCII code point.
   */
  ascii: Int32Array
  /** Whether the whole of `text` belongs to the set. */
  hasText: (text: string) => boolean
  /**
   * How a set with a member longer than one character matches, `null` for a set whose members are all one character: a property
   * of strings or a `\q{}` anywhere in it.
   */
  strings: {
    /** Length of the longest text of the set at `at`, starting there, or ending there when `backward`. `0` when there is none. */
    longest: (input: string, at: number, backward: boolean) => number
  } | null
  /**
   * Direct members of a bracketed class, in source order, so that coverage can credit each one separately. Empty for `.`, a class
   * escape and a class that is one set operation.
   */
  members: readonly SetMember[]
}

/** An element of a bracketed class that coverage reports as one member of its own. */
export type ClassMemberNode = Exclude<AST.CharacterClassElement, AST.ClassStringDisjunction>

/**
 * The members of a bracketed class in report order: one per direct element, and one per alternative of a `\q{}`, which is a member
 * of its own rather than a member of the disjunction.
 */
export function classMembers(node: AST.CharacterClass): (ClassMemberNode | AST.StringAlternative)[] {
  return node.elements.flatMap((element): (ClassMemberNode | AST.StringAlternative)[] => element.type === 'ClassStringDisjunction'
    ? element.alternatives
    : [element])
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

function asciiMemo(has: (codePoint: number) => boolean): { has: (codePoint: number) => boolean, ascii: Int32Array } {
  const ascii = new Int32Array(5)
  return {
    ascii,
    has(codePoint) {
      if (codePoint >= 0 && codePoint < 128) {
        if (ascii[4] === 0) {
          ascii[4] = 1
          for (let index = 0; index < 128; index++) {
            if (has(index))
              ascii[index >> 5]! |= 1 << (index & 31)
          }
        }
        return (ascii[codePoint >> 5]! & (1 << (codePoint & 31))) !== 0
      }
      return has(codePoint)
    },
  }
}

/**
 * @throws {UnsupportedError} when the pattern uses a feature outside `supportedFeatures`.
 */
export function compile(parsed: ParsedRegExp): Program {
  const unsupported = [...parsed.features].filter(feature => !supportedFeatures.has(feature))
  if (unsupported.length)
    throw new UnsupportedError(unsupported.sort())

  const unicode = parsed.flags.unicode || parsed.flags.unicodeSets
  // A leaf `RegExp` needs the pattern's own flag: `v` parses the class strings that `u` rejects.
  const mode = parsed.flags.unicodeSets
    ? 'v'
    : unicode
      ? 'u'
      : ''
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
    return `${mode}${flags.multiline ? 'm' : ''}${flags.dotAll ? 's' : ''}${flags.ignoreCase ? 'i' : ''}`
  }

  /** Flags of a leaf that is tested against a text of any length: `m` cannot change membership and `s` only matters for `.`. */
  function textFlags(flags: EffectiveFlags): string {
    return `${mode}${flags.ignoreCase ? 'i' : ''}`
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
  function memberTest(node: AST.Character | AST.CharacterClassRange): (codePoint: number) => boolean {
    const flags = flagsAt(node)
    if (node.type === 'Character') {
      return flags.ignoreCase
        ? codePoint => sameCharacter(node.value, codePoint)
        : codePoint => codePoint === node.value
    }
    if (flags.ignoreCase)
      return leafTest(`[${escapeCodePoint(node.min.value, unicode)}-${escapeCodePoint(node.max.value, unicode)}]`, flags)
    return codePoint => codePoint >= node.min.value && codePoint <= node.max.value
  }

  /** The set a character stands for when the `i` flag folds it: every character that folds to the same one. */
  function foldedCharacter(node: AST.Character): SetMatcher {
    const { has, ascii } = asciiMemo(codePoint => sameCharacter(node.value, codePoint))
    return {
      has,
      ascii,
      hasText: singleText(has),
      strings: null,
      members: [],
    }
  }

  /** Whether `text` is exactly the one character `has` accepts. */
  function singleText(has: (codePoint: number) => boolean): (text: string) => boolean {
    if (!unicode)
      return text => text.length === 1 && has(text.charCodeAt(0))
    return (text) => {
      const codePoint = text.codePointAt(0)!
      return text.length === characterWidth(codePoint) && has(codePoint)
    }
  }

  /** Whether the whole of `text` is one alternative of a `\q{}`. */
  function alternativeText(node: AST.StringAlternative): (text: string) => boolean {
    const fold = flagsAt(node).ignoreCase
    const expected = node.elements.map(element => element.value)
    return (text) => {
      const actual = [...text].map(character => character.codePointAt(0)!)
      if (actual.length !== expected.length)
        return false
      for (let index = 0; index < expected.length; index++) {
        const value = expected[index]!
        if (fold
          ? !sameCharacter(value, actual[index]!)
          : value !== actual[index]) {
          return false
        }
      }
      return true
    }
  }

  /** Whether one character belongs to the set an element of a class stands for. */
  function elementChar(node: AST.CharacterClassElement): (codePoint: number) => boolean {
    switch (node.type) {
      case 'Character':
      case 'CharacterClassRange':
        return memberTest(node)
      case 'CharacterSet':
        return leafTest(node.raw, flagsAt(node))
      case 'ClassStringDisjunction': {
        const alternatives = node.alternatives.map(alternative => alternativeText(alternative))
        return (codePoint) => {
          const text = String.fromCodePoint(codePoint)
          for (let index = 0; index < alternatives.length; index++) {
            if (alternatives[index]!(text))
              return true
          }
          return false
        }
      }
      default:
        return classChar(node)
    }
  }

  /** Whether one character belongs to a class or to the set operation it is made of, negation included. */
  function classChar(node: AST.CharacterClass | AST.ExpressionCharacterClass): (codePoint: number) => boolean {
    if (node.type === 'ExpressionCharacterClass') {
      const operand = operandChar(node.expression)
      return node.negate
        ? codePoint => !operand(codePoint)
        : operand
    }
    const elements = node.elements.map(element => elementChar(element))
    const inside = (codePoint: number) => {
      for (let index = 0; index < elements.length; index++) {
        if (elements[index]!(codePoint))
          return true
      }
      return false
    }
    return node.negate
      ? codePoint => !inside(codePoint)
      : inside
  }

  /** Whether one character belongs to a set operand, applying `&&` and `--`. */
  function operandChar(node: AST.ClassSetOperand | AST.ClassIntersection | AST.ClassSubtraction): (codePoint: number) => boolean {
    if (node.type !== 'ClassIntersection' && node.type !== 'ClassSubtraction')
      return elementChar(node)
    const left = operandChar(node.left)
    const right = operandChar(node.right)
    return node.type === 'ClassIntersection'
      ? codePoint => left(codePoint) && right(codePoint)
      : codePoint => left(codePoint) && !right(codePoint)
  }

  /** Whether a class, or a set operation anywhere inside it, can match a string: a property of strings or a `\q{}`. */
  function mayContainStrings(node: AST.Node): boolean {
    switch (node.type) {
      case 'ClassStringDisjunction':
        return true
      case 'CharacterSet':
        return node.kind === 'property' && node.strings
      case 'CharacterClass':
        return node.elements.some(element => mayContainStrings(element))
      case 'ExpressionCharacterClass':
        return mayContainStrings(node.expression)
      case 'ClassIntersection':
      case 'ClassSubtraction':
        // Either operand is enough: a false positive only makes the set slower.
        return mayContainStrings(node.left) || mayContainStrings(node.right)
      default:
        return false
    }
  }

  /** Length in code units of one alternative of a `\q{}`. */
  function alternativeLength(node: AST.StringAlternative): number {
    return node.elements.reduce((length, element) => length + characterWidth(element.value), 0)
  }

  /** Width in code units of the widest character a set can hold. */
  function widest(): number {
    return unicode
      ? 2
      : 1
  }

  /**
   * An upper bound in code units on the length of a text a set matches, or `Infinity` for a property of strings, whose
   * longest member is not known.
   */
  function maxTextLength(node: AST.Node): number {
    switch (node.type) {
      case 'Character':
        return characterWidth(node.value)
      case 'CharacterClassRange':
        return Math.max(characterWidth(node.min.value), characterWidth(node.max.value))
      case 'CharacterSet':
        return node.kind === 'property' && node.strings
          ? Infinity
          : widest()
      case 'ClassStringDisjunction':
        return node.alternatives.reduce((longest, alternative) => Math.max(longest, alternativeLength(alternative)), 0)
      case 'CharacterClass':
        return node.negate
          ? widest()
          : node.elements.reduce((longest, element) => Math.max(longest, maxTextLength(element)), 0)
      case 'ClassIntersection':
        return Math.min(maxTextLength(node.left), maxTextLength(node.right))
      case 'ClassSubtraction':
        return maxTextLength(node.left)
      case 'ExpressionCharacterClass':
        return node.negate
          ? widest()
          : maxTextLength(node.expression)
      default:
        return 0
    }
  }

  function textTest(node: AST.Node): (text: string) => boolean {
    const regexp = new RegExp(`^(?:${node.raw})$`, textFlags(flagsAt(node)))
    return text => regexp.test(text)
  }

  /**
   * The length in code units of the longest text a set matches at a position. A set whose longest member is not known is
   * anchored at the end of the input, so one search finds the start of the match.
   */
  function longestMatch(
    node: AST.CharacterSet | AST.CharacterClass | AST.ExpressionCharacterClass,
    hasText: (text: string) => boolean,
  ): (input: string, at: number, backward: boolean) => number {
    const flags = textFlags(flagsAt(node))
    const forward = new RegExp(`(?:${node.raw})`, `${flags}y`)
    const bound = maxTextLength(node)
    const anchored = bound === Infinity
      ? new RegExp(`(?:${node.raw})$`, flags)
      : null
    return (input, at, backward) => {
      if (!backward) {
        forward.lastIndex = at
        const match = forward.exec(input)
        return match
          ? match[0].length
          : 0
      }
      if (anchored) {
        const match = anchored.exec(input.slice(0, at))
        return match
          ? match[0].length
          : 0
      }
      for (let length = Math.min(at, bound); length > 0; length--) {
        if (hasText(input.slice(at - length, at)))
          return length
      }
      return 0
    }
  }

  /** Whether the whole of `text` belongs to one member of a class. */
  function elementText(node: ClassMemberNode): (text: string) => boolean {
    if (node.type === 'Character' || node.type === 'CharacterClassRange')
      return singleText(memberTest(node))
    if (mayContainStrings(node))
      return textTest(node)
    return singleText(node.type === 'CharacterSet'
      ? leafTest(node.raw, flagsAt(node))
      : classChar(node))
  }

  /** The member slots of a bracketed class, with the test of each member. */
  function memberSlots(node: AST.CharacterClass): SetMember[] {
    return classMembers(node).map(member => ({
      node: id(member),
      has: member.type === 'StringAlternative'
        ? alternativeText(member)
        : elementText(member),
    }))
  }

  function compileSet(node: AST.CharacterSet | AST.CharacterClass | AST.ExpressionCharacterClass): SetMatcher {
    const members = node.type === 'CharacterClass'
      ? memberSlots(node)
      : []
    let matcher: SetMatcher
    if (mayContainStrings(node)) {
      const hasText = textTest(node)
      const { has, ascii } = asciiMemo(codePoint => hasText(String.fromCodePoint(codePoint)))
      matcher = {
        has,
        ascii,
        hasText,
        strings: {
          longest: longestMatch(node, hasText),
        },
        members,
      }
    }
    else {
      const { has, ascii } = asciiMemo(node.type === 'CharacterSet'
        ? leafTest(node.raw, flagsAt(node))
        : classChar(node))
      matcher = {
        has,
        ascii,
        hasText: singleText(has),
        strings: null,
        members,
      }
    }
    sets[id(node)] = matcher
    return matcher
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
        sets[id(node)] = foldedCharacter(node)
        code.push(Op.set, id(node), scope, direction)
        break
      case 'CharacterSet':
      case 'CharacterClass':
      case 'ExpressionCharacterClass': {
        const { strings } = compileSet(node)
        if (!strings) {
          code.push(Op.set, id(node), scope, direction)
          break
        }
        const reg = registers++
        code.push(Op.setStrings, id(node), scope, direction, reg)
        code.push(Op.setShorter, id(node), scope, direction, reg)
        break
      }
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
        throw new Error(`No compiler for ${(node as AST.Node).type}`)
    }
  }

  disjunction(parsed.pattern, parsed.pattern.alternatives)
  code.push(Op.accept)
  const plain: EffectiveFlags = { ignoreCase: false, multiline: false, dotAll: false }
  const word = asciiMemo(leafTest('\\w', plain)).has
  const foldedWord = asciiMemo(leafTest('\\w', { ...plain, ignoreCase: true })).has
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
