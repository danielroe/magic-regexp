import type { Alternation, CharInput, Input, Optional, Repeated, STATE } from './internal'
import type { EscapeChar } from './types/escape'
import type { Alternated, AlternativeText, AnyInput, InputSource, Sequenced } from './types/sources'
import type { Alternatives } from './types/text'
import type { IsSingleChar } from './wrap'

import { joinSources } from './escape'
import { buildInput, createInput, kindOf } from './internal'
import { isSingleChar, wrap } from './wrap'

export type { Input }

/** The lone input's shape, or an atom when the joined value is one character. */
type JoinedShape<Inputs extends InputSource[], Value extends string>
  = Inputs extends [AnyInput]
    ? Inputs[0][typeof STATE]['shape']
    : IsSingleChar<Value> extends true ? 'atom' : 'other'

function quantify(inputs: InputSource[], quantifier: string) {
  const joined = exactly(...inputs)
  return `${wrap(`${joined}`, kindOf(joined))}${quantifier}`
}

function createCharInput<T extends string>(raw: T): CharInput<T> {
  const input = buildInput(`[${raw}]`, 'atom')
  const from = (charFrom: string, charTo: string) => createCharInput(`${raw}${escapeCharInput(charFrom)}-${escapeCharInput(charTo)}`)
  const orChar = Object.assign((chars: string) => createCharInput(`${raw}${escapeCharInput(chars)}`), { from })
  return Object.assign(input, { orChar, from })
}

function escapeCharInput<T extends string>(raw: T) {
  return raw.replace(/[-\\^\]]/g, '\\$&') as EscapeChar<T>
}

/** This matches any character in the string provided */
export const charIn = Object.assign(<T extends string>(chars: T) => {
  return createCharInput(escapeCharInput(chars))
}, createCharInput(''))

/** This matches any character that is not in the string provided */
export const charNotIn = Object.assign(<T extends string>(chars: T) => {
  return createCharInput(`^${escapeCharInput(chars)}`)
}, createCharInput('^'))

/**
 * This takes a variable number of inputs and matches any of them
 * @example
 * anyOf('foo', maybe('bar'), 'baz') // => /(?:foo|(?:bar)?|baz)/
 * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
 */
export function anyOf<Inputs extends InputSource[]>(...inputs: Inputs): Input<Alternation<Alternated<Inputs, '', []>['value']>, Alternated<Inputs, '', []>['groups'], Alternatives<Inputs extends [] ? '' : AlternativeText<Inputs>>, 'group'> {
  return buildInput(`(?:${inputs.map(a => exactly(a)).join('|')})`, 'atom')
}

export const char = createInput('.', 'atom')
export const word = createInput('\\b\\w+\\b')
export const wordChar = createInput('\\w', 'atom')
export const wordBoundary: Input<'\\b', [], [], 'other'> = buildInput('\\b')
export const digit = createInput('\\d', 'atom')
export const whitespace = createInput('\\s', 'atom')
export const letter = Object.assign(createInput('[a-zA-Z]', 'atom'), {
  lowercase: createInput('[a-z]', 'atom'),
  uppercase: createInput('[A-Z]', 'atom'),
})
export const tab: Input<'\\t', [], ['\t'], 'atom'> = buildInput('\\t', 'atom')
export const linefeed: Input<'\\n', [], ['\n'], 'atom'> = buildInput('\\n', 'atom')
export const carriageReturn: Input<'\\r', [], ['\r'], 'atom'> = buildInput('\\r', 'atom')

export const not = {
  word: createInput('\\W+'),
  wordChar: createInput('\\W', 'atom'),
  wordBoundary: buildInput('\\B') as Input<'\\B', [], [], 'other'>,
  digit: createInput('\\D', 'atom'),
  whitespace: createInput('\\S', 'atom'),
  letter: Object.assign(createInput('[^a-zA-Z]', 'atom'), {
    lowercase: createInput('[^a-z]', 'atom'),
    uppercase: createInput('[^A-Z]', 'atom'),
  }),
  tab: createInput('[^\\t]', 'atom'),
  linefeed: createInput('[^\\n]', 'atom'),
  carriageReturn: createInput('[^\\r]', 'atom'),
}

/**
 * Equivalent to `?` - takes a variable number of inputs and marks them as optional
 * @example
 * maybe('foo', exactly('ba?r')) // => /(?:fooba\?r)?/
 * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
 */
export const maybe: {
  <Inputs extends InputSource[]>(...inputs: Inputs): Optional<Sequenced<Inputs>['value'], Sequenced<Inputs>['groups'], JoinedShape<Inputs, Sequenced<Inputs>['value']>, '?'>
  /** match as few times as possible */
  fewest: <Inputs extends InputSource[]>(...inputs: Inputs) => Optional<Sequenced<Inputs>['value'], Sequenced<Inputs>['groups'], JoinedShape<Inputs, Sequenced<Inputs>['value']>, '??'>
} = Object.assign(
  <Inputs extends InputSource[]>(...inputs: Inputs) => buildInput(quantify(inputs, '?'), 'quantified'),
  {
    fewest: <Inputs extends InputSource[]>(...inputs: Inputs) => buildInput(quantify(inputs, '??'), 'quantified'),
  },
)

/**
 * This takes a variable number of inputs and concatenate their patterns, and escapes string inputs to match it exactly
 * @example
 * exactly('fo?o', maybe('bar')) // => /fo\?o(?:bar)?/
 * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
 */
export function exactly<Inputs extends InputSource[]>(...inputs: Inputs): Input<Sequenced<Inputs>['value'], Sequenced<Inputs>['groups'], Sequenced<Inputs>['text'], JoinedShape<Inputs, Sequenced<Inputs>['value']>> {
  const value = joinSources(inputs)
  const [only] = inputs
  const kind = inputs.length === 1 && typeof only !== 'string'
    ? kindOf(only)
    : isSingleChar(value)
      ? 'atom'
      : 'other'
  return buildInput(value, kind)
}

/**
 * Equivalent to `+` - this takes a variable number of inputs and marks them as repeatable, any number of times but at least once
 * @example
 * oneOrMore('foo', maybe('bar')) // => /(?:foo(?:bar)?)+/
 * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
 */
export const oneOrMore: {
  <Inputs extends InputSource[]>(...inputs: Inputs): Repeated<Sequenced<Inputs>['value'], Sequenced<Inputs>['groups'], JoinedShape<Inputs, Sequenced<Inputs>['value']>, '+'>
  /** match as few times as possible */
  fewest: <Inputs extends InputSource[]>(...inputs: Inputs) => Repeated<Sequenced<Inputs>['value'], Sequenced<Inputs>['groups'], JoinedShape<Inputs, Sequenced<Inputs>['value']>, '+?'>
} = Object.assign(
  <Inputs extends InputSource[]>(...inputs: Inputs) => buildInput(quantify(inputs, '+'), 'quantified'),
  {
    fewest: <Inputs extends InputSource[]>(...inputs: Inputs) => buildInput(quantify(inputs, '+?'), 'quantified'),
  },
)
