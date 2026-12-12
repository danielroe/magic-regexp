import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Automaton } from './automaton'

import { toAutomaton, unsupportedReason } from './automaton'
import { intersect, span } from './intervals'
import { literalPoints } from './partition'
import { search } from './search'

/** What `diff` may spend on a comparison. */
export interface DiffOptions {
  /** States of the product automaton the search may visit before giving up. Fewer than one is read as one, and a value that is not a number falls back to the default. */
  maxStates?: number
}

/** The outcome of comparing two patterns. */
export type DiffResult
  = | { kind: 'equivalent' }
    | { kind: 'different', text: string, matchedBy: 'before' | 'after' }
    | { kind: 'unknown', reason: string }

/** Product states the search may visit before a comparison gives up. */
export const DECIDING_STATES = 2000

const flagLetters: readonly (readonly [keyof AST.Flags, string])[] = [
  ['hasIndices', 'd'],
  ['global', 'g'],
  ['ignoreCase', 'i'],
  ['multiline', 'm'],
  ['dotAll', 's'],
  ['unicode', 'u'],
  ['unicodeSets', 'v'],
  ['sticky', 'y'],
]

/**
 * Compare what two patterns match under `RegExp.prototype.test`, and return the shortest text that only one of them matches.
 *
 * Returns `unknown` when a pattern uses syntax the comparison does not model, or when a comparison needs more states than it may
 * visit.
 */
export function diff(before: ParsedRegExp, after: ParsedRegExp, options: DiffOptions = {}): DiffResult {
  if (before.source === after.source && flagString(before) === flagString(after))
    return { kind: 'equivalent' }

  const limit = stateLimit(options.maxStates)
  const reason = unsupportedReason(before) ?? unsupportedReason(after)
  if (reason)
    return { kind: 'unknown', reason }

  const first = toAutomaton(before, limit)
  const second = toAutomaton(after, limit)
  if (!first || !second)
    return { kind: 'unknown', reason: 'the patterns are too large to compare' }

  if ((first.unicode || second.unicode) && (distinguishesSurrogates(first) || distinguishesSurrogates(second)))
    return { kind: 'unknown', reason: 'classes that tell lone surrogate code units apart are outside what the diff can compare' }

  const literals = literalPoints([
    ...writtenValues(before),
    ...writtenValues(after),
  ])
  const outcome = search(first, second, literals, limit)
  if (outcome.kind === 'too-large')
    return { kind: 'unknown', reason: 'the patterns are too large to compare' }
  return outcome
}

/** How many states a comparison may visit: at least one, and the default when the option is not a number. */
function stateLimit(maxStates: number | undefined): number {
  const requested = maxStates ?? DECIDING_STATES
  return Math.max(1, Number.isNaN(requested)
    ? DECIDING_STATES
    : requested)
}

function flagString(parsed: ParsedRegExp): string {
  let out = ''
  for (const [flag, letter] of flagLetters) {
    if (parsed.flags[flag])
      out += letter
  }
  return out
}

/** Every character a pattern writes out, in source order. */
function writtenValues(parsed: ParsedRegExp): number[] {
  const out: number[] = []
  for (const node of parsed.nodes) {
    if (node.type === 'Character')
      out.push(node.value)
  }
  return out
}

/** Whether a set takes some of the surrogate code units and not others, which a reader of code points cannot express. */
function distinguishesSurrogates(automaton: Automaton): boolean {
  const surrogates = span(0xD800, 0xDFFF)
  for (const set of automaton.sets) {
    for (const interval of intersect(set, surrogates)) {
      if (interval.lo !== 0xD800 || interval.hi !== 0xDFFF)
        return true
    }
  }
  return false
}
