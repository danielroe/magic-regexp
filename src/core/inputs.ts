import type { Alternation, CharInput, CharMember, CharSet, CharSetInput, Input, Members, Optional, Repeated, STATE, UnicodeProperty } from './internal'
import type { EscapeChar } from './types/escape'
import type { Group, RawGroups } from './types/groups'
import type { Alternated, AlternativeText, AnyInput, InputSource, Sequenced } from './types/sources'
import type { Alternatives } from './types/text'
import type { IsSingleChar } from './wrap'

import { joinSources } from './escape'
import { buildInput, createInput, kindOf, SET } from './internal'
import { isSingleChar, wrap } from './wrap'

export type { Input }

/** The lone input's shape, or an atom when the joined value is one character. */
type JoinedShape<Inputs extends InputSource[], Value extends string>
  = Inputs extends [AnyInput]
    ? Inputs[0][typeof STATE]['shape']
    : Inputs extends [string]
      ? OneChar<Inputs[0]> extends true ? 'atom' : 'other'
      : [Value] extends [`${infer _A}${infer _B}${infer _C}${infer _D}`]
          ? 'other'
          : IsSingleChar<Value> extends true ? 'atom' : 'other'

/** Whether each member of `Text` is one character. A lone string is one character exactly when its escaped value is. */
type OneChar<Text extends string> = Text extends `${string}${infer Tail}` ? Tail extends '' ? true : false : false

function quantify(inputs: InputSource[], quantifier: string) {
  const joined = exactly(...inputs)
  return `${wrap(`${joined}`, kindOf(joined))}${quantifier}`
}

const CLASS_ESCAPE_RE = /[\\^\]()[{}/|-]/g
const LEADING_PUNCTUATOR_RE = /^[&!#$%*+,.:;<=>?@~`]/
const DOUBLED_PUNCTUATOR_RE = /([&!#$%*+,.:;<=>?@~`])\1/g

function hexEscape(char: string) {
  return `\\x${char.charCodeAt(0).toString(16).padStart(2, '0')}`
}

function escapeSyntax(raw: string) {
  return raw.replace(CLASS_ESCAPE_RE, '\\$&')
}

function escapeDoubled(raw: string) {
  return raw.replace(DOUBLED_PUNCTUATOR_RE, (pair, punctuator: string) => `${punctuator}${hexEscape(pair[1])}`)
}

/**
 * Escapes a string for a character class or a `\q{...}` string, with a backslash on a syntax
 * character and a hex escape on a punctuator: both are valid under `u` and `v`. A punctuator is
 * escaped at the start of the string as well, so that a member can follow another member of the
 * class without the two forming an operator.
 */
function escapeCharInput<T extends string>(raw: T): EscapeChar<T> {
  return escapeDoubled(escapeSyntax(raw).replace(LEADING_PUNCTUATOR_RE, hexEscape)) as EscapeChar<T>
}

/** The content a class contributes as a member of another class: a negated class and a set expression keep their brackets. */
function nestedContent(raw: string) {
  return raw.startsWith('^') || raw.startsWith('[')
    ? `[${raw}]`
    : raw
}

function createSetInput(raw: string): CharSetInput<string> {
  const input = buildInput(`[${raw}]`, 'atom')
  const andChar = (...members: CharMember[]) => createSetInput(`[${raw}]&&[${escapeChars(members)}]`)
  const notChar = (...members: CharMember[]) => createSetInput(`[${raw}]--[${escapeChars(members)}]`)
  return Object.assign(input, {
    [SET]: nestedContent(raw),
    andChar,
    notChar,
  })
}

function createCharInput(raw: string): CharInput<string> {
  const input = buildInput(`[${raw}]`, 'atom')
  const from = (charFrom: string, charTo: string) => createCharInput(`${raw}${escapeCharInput(charFrom)}-${escapeCharInput(charTo)}`)
  const andChar = (...members: CharMember[]) => createSetInput(`[${raw}]&&[${escapeChars(members)}]`)
  const notChar = (...members: CharMember[]) => createSetInput(`[${raw}]--[${escapeChars(members)}]`)
  const orString = (...strings: string[]) => createCharInput(`${raw}\\q{${strings.map(value => escapeCharInput(value)).join('|')}}`)
  const orChar = Object.assign((...members: CharMember[]) => createCharInput(`${raw}${escapeChars(members)}`), { from })
  return Object.assign(input, {
    [SET]: nestedContent(raw),
    orChar,
    from,
    andChar,
    notChar,
    orString,
  })
}

/** An atom that is a character class, and the content it contributes as a member of another class. */
function classInput<V extends string, C extends string>(value: V, content: C): Input<V, [], [string], 'atom'> & CharSet<C> {
  return Object.assign(buildInput(value, 'atom'), { [SET]: content })
}

function escapeChars(members: CharMember[]) {
  return members.map((member) => {
    return typeof member === 'string'
      ? escapeCharInput(member)
      : member[SET]
  }).join('')
}

/**
 * This matches any character in the strings and character classes provided
 * @example
 * charIn('-_', whitespace) // => /[\-_\s]/
 * @argument members - arbitrary number of `string` or character class inputs, where `string` will be escaped
 */
export const charIn: (<M extends CharMember[]>(...members: M) => CharInput<Members<M>>) & CharInput<''> = Object.assign(
  (...members: CharMember[]) => createCharInput(escapeChars(members)),
  createCharInput(''),
) as (<M extends CharMember[]>(...members: M) => CharInput<Members<M>>) & CharInput<''>

/**
 * This matches any character that is not in the strings and character classes provided
 * @example
 * charNotIn(whitespace, '-') // => /[^\s\-]/
 * @argument members - arbitrary number of `string` or character class inputs, where `string` will be escaped
 */
export const charNotIn: (<M extends CharMember[]>(...members: M) => CharInput<`^${Members<M>}`>) & CharInput<'^'> = Object.assign(
  (...members: CharMember[]) => createCharInput(`^${escapeChars(members)}`),
  createCharInput('^'),
) as (<M extends CharMember[]>(...members: M) => CharInput<`^${Members<M>}`>) & CharInput<'^'>

/**
 * This takes a variable number of inputs and matches any of them
 * @example
 * anyOf('foo', maybe('bar'), 'baz') // => /(?:foo|(?:bar)?|baz)/
 * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
 */
export function anyOf<Inputs extends InputSource[]>(...inputs: Inputs): Input<Alternation<Alternated<Inputs, '', []>['value']>, Alternated<Inputs, '', []>['groups'], Alternatives<Inputs extends [] ? '' : AlternativeText<Inputs>>, 'group'> {
  return buildInput(`(?:${inputs.map(a => exactly(a)).join('|')})`, 'atom')
}

export const char: Input<'.', [], [string], 'atom'> = createInput('.', 'atom')

/**
 * This matches any character, including a line break, without needing the `s` flag. `char` is `.`,
 * which also matches a line break once the `s` flag is set. The result is a character class member,
 * so `charIn(anyChar, '_')` is `[\s\S_]`.
 * @example
 * anyChar.times.any() // => [\s\S]*
 */
export const anyChar: Input<'[\\s\\S]', [], [string], 'atom'> & CharSet<'\\s\\S'> = classInput('[\\s\\S]', '\\s\\S')

export const word: Input<'\\b\\w+\\b', [], [string], 'other'> = createInput('\\b\\w+\\b')
export const wordChar: Input<'\\w', [], [string], 'atom'> & CharSet<'\\w'> = classInput('\\w', '\\w')
export const wordBoundary: Input<'\\b', [], [], 'other'> = buildInput('\\b')
export const digit: Input<'\\d', [], [string], 'atom'> & CharSet<'\\d'> = classInput('\\d', '\\d')
export const whitespace: Input<'\\s', [], [string], 'atom'> & CharSet<'\\s'> = classInput('\\s', '\\s')
export const letter: Input<'[a-zA-Z]', [], [string], 'atom'> & CharSet<'a-zA-Z'> & {
  lowercase: Input<'[a-z]', [], [string], 'atom'> & CharSet<'a-z'>
  uppercase: Input<'[A-Z]', [], [string], 'atom'> & CharSet<'A-Z'>
} = Object.assign(classInput('[a-zA-Z]', 'a-zA-Z'), {
  lowercase: classInput('[a-z]', 'a-z'),
  uppercase: classInput('[A-Z]', 'A-Z'),
})
export const tab: Input<'\\t', [], ['\t'], 'atom'> & CharSet<'\\t'> = Object.assign(buildInput('\\t', 'atom'), { [SET]: '\\t' })
export const linefeed: Input<'\\n', [], ['\n'], 'atom'> & CharSet<'\\n'> = Object.assign(buildInput('\\n', 'atom'), { [SET]: '\\n' })
export const carriageReturn: Input<'\\r', [], ['\r'], 'atom'> & CharSet<'\\r'> = Object.assign(buildInput('\\r', 'atom'), { [SET]: '\\r' })

function createProperty(escape: 'p' | 'P', property: string, value?: string) {
  const name = value === undefined
    ? property
    : `${property}=${value}`
  const content = `\\${escape}{${name}}`
  return classInput(content, content)
}

/**
 * This matches a Unicode property: a general category or binary property name, or a script value
 * with its property key. The `u` flag is needed, or `v` for a property of strings.
 * @example
 * unicodeProperty('Letter') // => /\p{Letter}/u
 * unicodeProperty('Script', 'Greek') // => /\p{Script=Greek}/u
 * @argument property - a general category or binary property name, or the property key when a value is given
 * @argument value - the property value, for the `General_Category`, `Script` and `Script_Extensions` properties
 */
export const unicodeProperty: UnicodeProperty<'p'> = ((property: string, value?: string) => createProperty('p', property, value)) as UnicodeProperty<'p'>

export const not: {
  word: Input<'\\W+', [], [string], 'other'>
  wordChar: Input<'\\W', [], [string], 'atom'> & CharSet<'\\W'>
  wordBoundary: Input<'\\B', [], [], 'other'>
  digit: Input<'\\D', [], [string], 'atom'> & CharSet<'\\D'>
  whitespace: Input<'\\S', [], [string], 'atom'> & CharSet<'\\S'>
  letter: Input<'[^a-zA-Z]', [], [string], 'atom'> & CharSet<'[^a-zA-Z]'> & {
    lowercase: Input<'[^a-z]', [], [string], 'atom'> & CharSet<'[^a-z]'>
    uppercase: Input<'[^A-Z]', [], [string], 'atom'> & CharSet<'[^A-Z]'>
  }
  tab: Input<'[^\\t]', [], [string], 'atom'> & CharSet<'[^\\t]'>
  linefeed: Input<'[^\\n]', [], [string], 'atom'> & CharSet<'[^\\n]'>
  carriageReturn: Input<'[^\\r]', [], [string], 'atom'> & CharSet<'[^\\r]'>
  /** The negated form of {@link unicodeProperty}. */
  unicodeProperty: UnicodeProperty<'P'>
} = {
  word: createInput('\\W+'),
  wordChar: classInput('\\W', '\\W'),
  wordBoundary: buildInput('\\B'),
  digit: classInput('\\D', '\\D'),
  whitespace: classInput('\\S', '\\S'),
  letter: Object.assign(classInput('[^a-zA-Z]', '[^a-zA-Z]'), {
    lowercase: classInput('[^a-z]', '[^a-z]'),
    uppercase: classInput('[^A-Z]', '[^A-Z]'),
  }),
  tab: classInput('[^\\t]', '[^\\t]'),
  linefeed: classInput('[^\\n]', '[^\\n]'),
  carriageReturn: classInput('[^\\r]', '[^\\r]'),
  /** The negated form of {@link unicodeProperty}. */
  unicodeProperty: ((property: string, value?: string) => createProperty('P', property, value)) as UnicodeProperty<'P'>,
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
 * This inserts a pattern exactly as written, without escaping it, for syntax the other helpers do not
 * cover. The types cannot count the capture groups inside a pattern, so a literal that may contain
 * one widens every positional capture after it to `string | undefined`. The flags of a `RegExp` are
 * ignored: only its source is used
 * @example
 * raw('[1-9]') // => /[1-9]/
 * raw(/[1-9]/g) // => /[1-9]/
 * @argument pattern - a pattern string, or a `RegExp` whose source is used
 */
export const raw: {
  <Pattern extends string>(pattern: Pattern): Input<Pattern, RawGroups<Pattern>, [string], 'other'>
  (pattern: RegExp): Input<string, Group[], [string], 'other'>
} = (pattern: string | RegExp) => buildInput(
  typeof pattern === 'string'
    ? pattern
    : pattern.source,
  'other',
)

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
