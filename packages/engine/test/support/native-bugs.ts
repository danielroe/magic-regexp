import type { ParsedRegExp } from '../../src'
import type { Outcome } from './outcome'

import { isDeepStrictEqual } from 'node:util'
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

/**
 * Names the native engine bug behind a disagreement between `outcome` and native RegExp, if there is one.
 * Such a disagreement is not a failure.
 *
 * V8 before 15.7 gives up a whole match attempt where it should backtrack out of an unbounded lazy quantifier:
 * `/[^]*?x^|/.exec('')` returns `null` instead of an empty match. Bounded quantifiers are not affected, so `outcome`
 * is excused when native RegExp returns it for the pattern with bounds on its lazy quantifiers.
 *
 * TODO: delete once CI runs a Node with V8 15.7, which has the fix (V8 670996fac80, https://crrev.com/c/8497473).
 */
export function nativeBug(parsed: ParsedRegExp, input: string, lastIndex: number, outcome: Outcome): string | undefined {
  const bounded = boundLazyQuantifiers(parsed, input.length)
  if (bounded !== parsed.source && isDeepStrictEqual(nativeOutcome(bounded, parsed.flags.raw, input, lastIndex), outcome))
    return 'V8 before 15.7: no backtracking out of an unbounded lazy quantifier'
}
