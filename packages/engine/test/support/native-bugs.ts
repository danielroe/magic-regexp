import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '../../src'
import type { Outcome } from './outcome'

import { isDeepStrictEqual } from 'node:util'
import { parse } from '../../src'
import { nativeOutcome } from './outcome'

/**
 * The pattern with an upper bound on every unbounded lazy quantifier. The bound is above `min` plus the input length, which
 * no match can reach: an iteration beyond `min` has to consume input. Results for inputs up to that length do not change.
 */
export function boundLazyQuantifiers(parsed: ParsedRegExp, inputLength: number): string {
  const quantifiers = parsed.nodes.filter(node => node.type === 'Quantifier').filter(node => !node.greedy && node.max === Infinity)
  let { source } = parsed
  for (const { min, element, end } of quantifiers.sort((a, b) => b.end - a.end))
    source = `${source.slice(0, element.end)}{${min},${min + inputLength + 1}}?${source.slice(end)}`
  return source
}

function isAstral(codePoint: number | undefined): boolean {
  return codePoint !== undefined && codePoint > 0xFFFF
}

/**
 * The exec call of a `u` or `v` pattern as the search loop of `RegExpBuiltinExec`, with native RegExp deciding each match
 * attempt in a sticky call of its own. The first attempt is at `lastIndex` (0 without `g` or `y`), or at the start of the
 * surrogate pair when that index is between its two code units. A failed attempt is followed by one at the next code point,
 * and under `y` by none.
 */
export function stickyScan(source: string, flags: string, input: string, lastIndex: number): Outcome {
  const sticky = flags.includes('y')
  const tracksLastIndex = sticky || flags.includes('g')
  const attemptFlags = `${flags.replace(/[gy]/g, '')}y`

  let start = tracksLastIndex
    ? Math.max(Math.trunc(lastIndex) || 0, 0)
    : 0
  if (isAstral(input.codePointAt(start - 1)))
    start--

  while (start <= input.length) {
    const { match } = nativeOutcome(source, attemptFlags, input, start)
    if (match) {
      return {
        lastIndex: tracksLastIndex
          ? start + match.captures[0]!.length
          : lastIndex,
        match,
      }
    }
    if (sticky)
      break
    start += isAstral(input.codePointAt(start))
      ? 2
      : 1
  }
  return {
    lastIndex: tracksLastIndex
      ? 0
      : lastIndex,
    match: null,
  }
}

function isAtom(node: AST.Node): boolean {
  switch (node.type) {
    case 'Character':
    case 'CharacterSet':
    case 'CharacterClass':
    case 'ExpressionCharacterClass':
      return node.parent.type === 'Alternative' || node.parent.type === 'Quantifier'
    case 'Backreference':
      return true
    case 'Assertion':
      return node.kind !== 'lookahead' && node.kind !== 'lookbehind'
    default:
      return false
  }
}

function ignoresCase(node: AST.Node, flags: AST.Flags): boolean {
  for (let scope = node.parent; scope; scope = scope.parent) {
    if (scope.type !== 'Group' || !scope.modifiers)
      continue
    if (scope.modifiers.add.ignoreCase)
      return true
    if (scope.modifiers.remove?.ignoreCase)
      return false
  }
  return flags.ignoreCase
}

/**
 * The pattern with every atom, backreference, `^`, `$`, `\b` and `\B` in two modifier groups of its own. The inner group
 * sets `i` to what is in effect there already and the outer one sets the opposite, so neither changes what the pattern
 * matches: `(?i:a)b` becomes `(?i:(?-i:(?i:a)))(?i:(?-i:b))`. A `\` that is a character by itself (Annex B, before a `c`
 * that starts no control escape) is written `\\`.
 */
export function restateModifiers(parsed: ParsedRegExp): string {
  let { source } = parsed
  for (const atom of parsed.nodes.filter(isAtom).reverse()) {
    const [outer, inner] = ignoresCase(atom, parsed.flags)
      ? ['-i', 'i']
      : ['i', '-i']
    const raw = atom.raw === '\\'
      ? '\\\\'
      : atom.raw
    source = `${source.slice(0, atom.start)}(?${outer}:(?${inner}:${raw}))${source.slice(atom.end)}`
  }
  return source
}

function searchBug(parsed: ParsedRegExp, input: string, lastIndex: number, outcome: Outcome): string | undefined {
  const { source, flags } = parsed
  const bounded = boundLazyQuantifiers(parsed, input.length)
  if (bounded !== source && isDeepStrictEqual(nativeOutcome(bounded, flags.raw, input, lastIndex), outcome))
    return 'V8 before 15.7: no backtracking out of an unbounded lazy quantifier'
  if ((flags.unicode || flags.unicodeSets) && isDeepStrictEqual(stickyScan(source, flags.raw, input, lastIndex), outcome))
    return 'V8 14.6: search by code unit under u and v'
}

/**
 * Names the native engine bug behind a disagreement between `outcome` and native RegExp, if there is one.
 * Such a disagreement is not a failure.
 *
 * V8 before 15.7 gives up a whole match attempt where it should backtrack out of an unbounded lazy quantifier:
 * `/[^]*?x^|/.exec('')` returns `null` instead of an empty match. Bounded quantifiers are not affected, so `outcome`
 * is excused when native RegExp returns it for the pattern with bounds on its lazy quantifiers.
 *
 * TODO: delete once CI runs a Node with V8 15.7, which has the fix (V8 670996fac80, https://crrev.com/c/8497473).
 *
 * V8 14.6 searches by code unit under `u` and `v`, where `AdvanceStringIndex` moves by code point. A search can match
 * between the two code units of a surrogate pair (`/\B/gu.exec('a\u{1F600}')` returns index 2 instead of 3). A sticky
 * call whose `lastIndex` is there makes a second attempt at it (`/\B/uy`, index 2 instead of `null`). A search without
 * `g` for a pattern that ends in `$` starts at the end minus the longest possible match, with a class counted as one code
 * unit (`/[^a-z]$/u.exec('\u{1F600}')` returns `null` instead of index 0). A single sticky attempt at a code point
 * boundary is not affected, so `outcome` is excused when it is what `stickyScan` returns.
 *
 * V8 before 15.4 keeps the flags of modifier groups as one mutable value in the parser and in the compiler, and reads it in
 * an order that is not the pattern's. An atom can get the `i` flag of a group it is not in: `/(?i:ab|x|y)/.exec('X')` and
 * `/(?-i:)[a-z]/iu.exec('B')` return `null`, and `/x|x(?i:b{4,9})/.exec('X')` matches when V8 compiles without regexp
 * optimisation, as it does in a long-running process. An atom directly inside a modifier group gets the flags of that group,
 * so in a pattern with modifiers `outcome` is excused when native RegExp returns it for what `restateModifiers` gives, or
 * when one of the two checks above excuses it for that pattern.
 *
 * TODO: delete once CI runs a Node with V8 15.4, which keeps the flags on each node (V8 4cc98031138, https://crrev.com/c/8260876).
 */
export function nativeBug(parsed: ParsedRegExp, input: string, lastIndex: number, outcome: Outcome): string | undefined {
  const searched = searchBug(parsed, input, lastIndex, outcome)
  if (searched || !parsed.nodes.some(node => node.type === 'Modifiers'))
    return searched

  const leak = 'V8 before 15.4: modifier flags leak out of their group'
  const restated = parse(restateModifiers(parsed), parsed.flags.raw)
  if (isDeepStrictEqual(nativeOutcome(restated.source, restated.flags.raw, input, lastIndex), outcome))
    return leak
  const also = searchBug(restated, input, lastIndex, outcome)
  return also && `${leak}, and ${also}`
}
