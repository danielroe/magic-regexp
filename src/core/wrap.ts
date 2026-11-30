import type { StripEscapes } from './types/escape'

/**
 * What an input's value is at runtime. `atom` takes a quantifier directly;
 * `quantified` is an atom that already has one, so it can still be rewritten
 * into a capture group but cannot take another.
 */
export type InputKind = 'atom' | 'quantified' | 'other'

/**
 * `InputKind` with the detail that types need to place a capture group.
 * `group` is an atom that is a non-capturing group. `repeated` and `optional`
 * are a quantified non-capturing group, which `grouped()` captures inside the
 * quantifier: `optional` when the quantifier allows zero repetitions.
 */
export type Shape = InputKind | 'group' | 'repeated' | 'optional'

/** Whether `Value` is one character, optionally escaped. */
export type IsSingleChar<Value extends string> = StripEscapes<Value> extends `${infer Head}${infer Tail}`
  ? Tail extends ''
    ? Head extends '' ? false : true
    : false
  : false

const SINGLE_CHAR_RE = /^\\?.$/s

export function isSingleChar(value: string) {
  return SINGLE_CHAR_RE.test(value)
}

export function wrap(value: string, kind: InputKind) {
  return kind === 'atom'
    ? value
    : `(?:${value})`
}
