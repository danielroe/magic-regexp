import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'

import { childNodes, parse } from '@magic-regexp/engine'

export type SyntaxRole = 'literal' | 'class' | 'quantifier' | 'group' | 'assertion' | 'neutral' | 'plain'

/** A regex literal as typed in the box, split into its source and flags. Offsets are into the typed text. */
export interface Literal {
  text: string
  source: string
  flags: string
  /** Offset of the first character of the source in `text`. */
  sourceStart: number
  /** Offset of the first flag in `text`, or `null` when the literal has no closing slash. */
  flagsStart: number | null
}

export function splitLiteral(text: string): Literal {
  if (!text.startsWith('/')) {
    return {
      text,
      source: text,
      flags: '',
      sourceStart: 0,
      flagsStart: null,
    }
  }
  const close = text.lastIndexOf('/')
  const escapes = /\\*$/.exec(text.slice(1, close))![0].length
  if (close > 0 && escapes % 2 === 0 && /^[a-z]*$/i.test(text.slice(close + 1))) {
    return {
      text,
      source: text.slice(1, close),
      flags: text.slice(close + 1),
      sourceStart: 1,
      flagsStart: close + 1,
    }
  }
  return {
    text,
    source: text.slice(1),
    flags: '',
    sourceStart: 1,
    flagsStart: null,
  }
}

export function formatLiteral(source: string, flags = ''): string {
  return `/${source}/${flags}`
}

export interface PatternError {
  /** What is wrong, as one sentence fragment. */
  problem: string
  /** Offsets of the offending token in the typed text. */
  start: number
  end: number
  /** Where the problem is, for the alert line. */
  where: string
}

export type ParseOutcome
  = | { ok: true, literal: Literal, parsed: ParsedRegExp }
    | { ok: false, literal: Literal, error: PatternError }

function unmatchedOpener(source: string, until: number, opener: '(' | '['): number {
  const opens: number[] = []
  let inClass = false
  for (let i = 0; i < until; i++) {
    const char = source[i]
    if (char === '\\') {
      i++
      continue
    }
    if (inClass) {
      if (char === ']') {
        inClass = false
        if (opener === '[')
          opens.pop()
      }
      continue
    }
    if (char === '[') {
      inClass = true
      if (opener === '[')
        opens.push(i)
    }
    else if (opener === '(' && char === '(') {
      opens.push(i)
    }
    else if (opener === '(' && char === ')') {
      opens.pop()
    }
  }
  return opens.at(-1) ?? -1
}

/** The span of the token a regexpp syntax error is about, in source offsets. */
function offendingToken(source: string, message: string, index: number): [number, number] {
  const at = Math.min(Math.max(index, 0), Math.max(source.length - 1, 0))
  const before = (needle: string) => source.lastIndexOf(needle, Math.max(index - 1, 0))
  if (/Unterminated group/.test(message)) {
    const open = unmatchedOpener(source, source.length, '(')
    if (open >= 0)
      return [open, open + (source.slice(open).match(/^\(\?(?:<[=!]|<[^>]*>|[:=!])?/)?.[0].length ?? 1)]
  }
  if (/Unterminated character class/.test(message)) {
    const open = unmatchedOpener(source, source.length, '[')
    if (open >= 0)
      return [open, open + 1]
  }
  if (/Nothing to repeat/.test(message)) {
    return [
      Math.max(index - 1, 0),
      Math.max(index, 1),
    ]
  }
  if (/out of order in character class/.test(message)) {
    const open = before('[')
    return [
      open >= 0
        ? open
        : at,
      index + 1,
    ]
  }
  if (/out of order in \{\} quantifier/.test(message)) {
    const open = before('{')
    return [
      open >= 0
        ? open
        : at,
      index,
    ]
  }
  if (/capture group name|named capture/.test(message)) {
    const open = message.includes('referenced')
      ? before('\\k<')
      : before('(?<')
    if (open >= 0) {
      const close = source.indexOf('>', open)
      return [
        open,
        close >= 0
          ? close + 1
          : index,
      ]
    }
  }
  if (/escape|property/i.test(message)) {
    const open = before('\\')
    if (open >= 0) {
      return [open, Math.max(index, open + 1) + (source[index] === '}'
        ? 1
        : 0)]
    }
  }
  return [at, at + 1]
}

function describe(message: string): string {
  const problem = message.replace(/^Invalid regular expression: (?:\/.*\/[a-z]*: )?/s, '')
  return problem.charAt(0).toUpperCase() + problem.slice(1)
}

export function parseLiteral(text: string): ParseOutcome {
  const literal = splitLiteral(text)
  try {
    return {
      ok: true,
      literal,
      parsed: parse(literal.source, literal.flags),
    }
  }
  catch (error) {
    const message = error instanceof Error
      ? error.message
      : String(error)
    const index = (error as { index?: number }).index ?? 0
    if (/flag/i.test(message) && literal.flagsStart !== null) {
      const flag = /'(.)'/.exec(message)?.[1]
      const offset = flag
        ? literal.flags.lastIndexOf(flag)
        : 0
      const start = literal.flagsStart + Math.max(offset, 0)
      return {
        ok: false,
        literal,
        error: {
          problem: describe(message),
          start,
          end: start + 1,
          where: `at character ${start + 1}`,
        },
      }
    }
    const [start, end] = offendingToken(literal.source, message, index)
    return {
      ok: false,
      literal,
      error: {
        problem: describe(message),
        start: literal.sourceStart + start,
        end: literal.sourceStart + Math.max(end, start + 1),
        where: `at character ${literal.sourceStart + start + 1}`,
      },
    }
  }
}

/** A run of the typed text in one syntax role, or a bracket set wrapping more runs. */
export type Segment
  = | { kind: 'text', text: string, role: SyntaxRole, node?: number, invalid?: boolean }
    | { kind: 'set', role: SyntaxRole, node?: number, depth: number, label?: string, children: Segment[] }

function roleOf(node: AST.Node, inClass: boolean): SyntaxRole {
  if (inClass)
    return 'class'
  switch (node.type) {
    case 'Character':
      return 'literal'
    case 'CharacterSet':
    case 'CharacterClass':
    case 'CharacterClassRange':
    case 'ClassStringDisjunction':
    case 'ExpressionCharacterClass':
    case 'ClassIntersection':
    case 'ClassSubtraction':
    case 'StringAlternative':
      return 'class'
    case 'Quantifier':
    case 'Group':
    case 'Modifiers':
    case 'ModifierFlags':
      return 'quantifier'
    case 'CapturingGroup':
    case 'Backreference':
      return 'group'
    case 'Assertion':
      return 'assertion'
    default:
      return 'neutral'
  }
}

function isSet(node: AST.Node): boolean {
  return node.type === 'CapturingGroup'
    || node.type === 'Group'
    || node.type === 'CharacterClass'
    || (node.type === 'Assertion' && (node.kind === 'lookahead' || node.kind === 'lookbehind'))
}

function inherits(node: AST.Node): boolean {
  return node.type === 'Alternative' || node.type === 'Modifiers' || node.type === 'ModifierFlags'
}

/**
 * The highlighted layer of the regex box: the typed text, in order, cut into runs by syntax role,
 * with every bracket set nested as its own segment. Joining every run gives back `literal.text`.
 */
export function segmentsFor(literal: Literal, parsed: ParsedRegExp): Segment[] {
  const offset = literal.sourceStart
  const groupNumbers = new Map(parsed.groups.map((group, index) => [group, index + 1]))

  const build = (node: AST.Node, depth: number, inClass: boolean, inheritedRole: SyntaxRole): Segment[] => {
    const id = parsed.ids.get(node)!
    const role = inherits(node)
      ? inheritedRole
      : roleOf(node, inClass)
    const childClass = inClass || node.type === 'CharacterClass' || node.type === 'ExpressionCharacterClass' || node.type === 'ClassStringDisjunction'
    const set = isSet(node)
    const childDepth = set
      ? depth + 1
      : depth
    const out: Segment[] = []
    let cursor = node.start
    for (const child of childNodes(node)) {
      if (child.start > cursor) {
        out.push({
          kind: 'text',
          text: parsed.source.slice(cursor, child.start),
          role,
          node: id,
        })
      }
      out.push(...build(child, childDepth, childClass, role))
      cursor = child.end
    }
    if (node.end > cursor) {
      out.push({
        kind: 'text',
        text: parsed.source.slice(cursor, node.end),
        role,
        node: id,
      })
    }
    if (!set)
      return out
    const label = node.type === 'CapturingGroup'
      ? (node.name ?? String(groupNumbers.get(node)))
      : undefined
    return [
      {
        kind: 'set',
        role,
        node: id,
        depth,
        label,
        children: out,
      },
    ]
  }

  const segments: Segment[] = []
  if (offset) {
    segments.push({
      kind: 'text',
      text: literal.text.slice(0, offset),
      role: 'neutral',
    })
  }
  segments.push(...build(parsed.pattern, 0, false, 'neutral'))
  if (literal.flagsStart !== null) {
    segments.push({
      kind: 'text',
      text: literal.text.slice(offset + literal.source.length),
      role: 'neutral',
    })
  }
  return segments
}

function withoutIds(segments: Segment[]): Segment[] {
  return segments.map(segment => segment.kind === 'text'
    ? { ...segment, node: undefined }
    : {
        ...segment,
        node: undefined,
        children: withoutIds(segment.children),
      })
}

/**
 * The layer for text that does not parse: the part before the offending token keeps its colours when it parses on its own,
 * the offending token is marked, and the rest is plain. Node ids are left out, as they belong to no parsed pattern.
 */
export function invalidSegments(literal: Literal, error: PatternError): Segment[] {
  const { text } = literal
  const start = Math.min(error.start, text.length)
  const end = Math.min(Math.max(error.end, start), text.length)
  const sourceEnd = literal.sourceStart + literal.source.length
  const prefixEnd = Math.min(start, sourceEnd)

  let before: Segment[] = [
    {
      kind: 'text',
      text: text.slice(0, start),
      role: 'plain',
    },
  ]
  if (prefixEnd >= literal.sourceStart) {
    const source = literal.source.slice(0, prefixEnd - literal.sourceStart)
    const prefix: Literal = {
      text: text.slice(0, prefixEnd),
      source,
      flags: '',
      sourceStart: literal.sourceStart,
      flagsStart: null,
    }
    for (const flags of [literal.flags, '']) {
      try {
        before = withoutIds(segmentsFor(prefix, parse(source, flags)))
        if (start > prefixEnd) {
          before.push({
            kind: 'text',
            text: text.slice(prefixEnd, start),
            role: 'neutral',
          })
        }
        break
      }
      catch {}
    }
  }

  return [
    ...before,
    {
      kind: 'text',
      text: text.slice(start, end),
      role: 'plain',
      invalid: true,
    },
    {
      kind: 'text',
      text: text.slice(end),
      role: 'plain',
    },
  ].filter(segment => segment.kind !== 'text' || segment.text.length) as Segment[]
}
