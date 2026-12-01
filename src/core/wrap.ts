import type { StripEscapes } from './types/escape'

/**
 * What an input's value is at runtime. `atom` takes a quantifier directly;
 * `quantified` is an atom that already has one, so it cannot take another
 * without wrapping.
 */
export type InputKind = 'atom' | 'quantified' | 'other'

/**
 * `InputKind` with the detail the types need: `group` is an atom that is a
 * non-capturing group, and `repeated` and `optional` are a quantified
 * non-capturing group, `optional` when the quantifier allows zero repetitions.
 */
export type Shape = InputKind | 'group' | 'repeated' | 'optional'

/** A zero-width assertion, which a quantifier has to wrap in a group rather than follow directly. */
type Assertion = '\\b' | '\\B' | '^' | '$'

/** Whether `Value` is one character, optionally escaped, that a quantifier can follow directly. */
export type IsSingleChar<Value extends string> = [Value] extends [Assertion]
  ? false
  : StripEscapes<Value> extends `${infer Head}${infer Tail}`
    ? Tail extends ''
      ? Head extends '' ? false : true
      : false
    : false

const SINGLE_CHAR_RE = /^\\?.$/s

const ASSERTION_RE = /^(?:\\b|[$^])$/i

export function isSingleChar(value: string) {
  return SINGLE_CHAR_RE.test(value) && !ASSERTION_RE.test(value)
}

export function wrap(value: string, kind: InputKind) {
  return kind === 'atom'
    ? value
    : `(?:${value})`
}
