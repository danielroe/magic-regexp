import type { EscapeChar } from './types/escape'
import type { Group, GroupNames, OptionalGroups, UnmatchedGroups, WideGroups } from './types/groups'
import type { Alternated, AlternativeText, AnyInput, InputArgument, InputSource, InputState, Sequenced } from './types/sources'
import type { Alternatives, TextOf, TextPart } from './types/text'
import type { UnicodeBinaryProperty, UnicodeGeneralCategory, UnicodeScript, UnicodeStringProperty } from './types/unicode'
import type { InputKind, Shape } from './wrap'

import { joinSources } from './escape'
import { wrap } from './wrap'

const GROUPED_AS_REPLACE_RE = /^(?:\(\?:(.*)\)|(.+))$/s

export const KIND: unique symbol = Symbol('magic-regexp.kind')

/** Keys the type-only state of an input. No input has this property at runtime. */
export declare const STATE: unique symbol

export type Repeated<V extends string, G extends Group[], K extends Shape, Quantifier extends string>
  = K extends 'atom'
    ? Input<`${V}${Quantifier}`, G, [string], 'quantified'>
    : K extends 'group'
      ? Input<`${V}${Quantifier}`, G, [string], 'repeated'>
      : Input<`(?:${V})${Quantifier}`, G, [string], 'repeated'>

/** The input for a quantifier that allows zero repetitions, which leaves every group inside it optional. */
export type Optional<V extends string, G extends Group[], K extends Shape, Quantifier extends string>
  = K extends 'atom'
    ? Input<`${V}${Quantifier}`, OptionalGroups<G>, [string], 'quantified'>
    : K extends 'group'
      ? Input<`${V}${Quantifier}`, OptionalGroups<G>, [string], 'optional'>
      : Input<`(?:${V})${Quantifier}`, OptionalGroups<G>, [string], 'optional'>

/** A named group replaces the non-capturing group that already encloses the whole value. */
type Named<V extends string, G extends Group[], T extends TextPart[], K extends Shape, Name extends string>
  = K extends 'group'
    ? Input<V extends `(?:${infer S})` ? `(?<${Name}>${S})` : `(?<${Name}>${V})`, [[Name, TextOf<T>], ...G], T, 'atom'>
    : Input<`(?<${Name}>${V})`, [[Name, TextOf<T>], ...G], T, 'atom'>

/** A capture group around the whole input, including any quantifier it ends with. */
type Captured<V extends string, G extends Group[], T extends TextPart[], K extends Shape>
  = K extends 'group'
    ? Input<Capture<V>, [[null, TextOf<T>], ...G], T, 'atom'>
    : Input<`(${V})`, [[null, TextOf<T>], ...G], T, 'atom'>

type Capture<V extends string> = V extends `(?:${infer S}` ? `(${S}` : `(${V})`

/** The value of an alternation, from alternatives that are each prefixed with `|`. */
export type Alternation<Value extends string> = Value extends `|${infer V}` ? `(?:${V})` : '(?:)'

type NotAfter<V extends string, G extends Group[], T extends TextPart[], LV extends string, LG extends Group[]>
  = LG extends []
    ? Input<`(?<!${LV})${V}`, G, T, 'other'>
    : Input<`(?<!${LV})${V}`, [...UnmatchedGroups<LG>, ...G], T, 'other'>

type NotBefore<V extends string, G extends Group[], T extends TextPart[], LV extends string, LG extends Group[]>
  = LG extends []
    ? Input<`${V}(?!${LV})`, G, T, 'other'>
    : Input<`${V}(?!${LV})`, [...G, ...UnmatchedGroups<LG>], T, 'other'>

interface And<out V extends string, out G extends Group[], out T extends TextPart[]> {
  <I extends InputSource[]>(...inputs: I): Input<`${V}${Sequenced<I>['value']}`, [...G, ...Sequenced<I>['groups']], [...T, ...Sequenced<I>['text']], 'other'>
  /** this adds a new pattern to the current input, with the pattern reference to a named group. */
  referenceTo: <N extends GroupNames<G>>(groupName: N) => Input<`${V}\\k<${N}>`, G, [...T, string], 'other'>
}

interface Times<out V extends string, out G extends Group[], out K extends Shape> {
  <N extends number>(number: N): 0 extends N ? Optional<V, G, K, `{${N}}`> : Repeated<V, G, K, `{${N}}`>
  any: {
    /** specify that the expression can repeat any number of times, _including none_ */
    (): Optional<V, G, K, '*'>
    /** match as few times as possible */
    fewest: () => Optional<V, G, K, '*?'>
  }
  atLeast: {
    /** specify that the expression must occur at least `N` times */
    <N extends number>(number: N): 0 extends N ? Optional<V, G, K, `{${N},}`> : Repeated<V, G, K, `{${N},}`>
    /** match as few times as possible */
    fewest: <N extends number>(number: N) => 0 extends N ? Optional<V, G, K, `{${N},}?`> : Repeated<V, G, K, `{${N},}?`>
  }
  atMost: {
    /** specify that the expression must occur at most `N` times */
    <N extends number>(number: N): Optional<V, G, K, `{0,${N}}`>
    /** match as few times as possible */
    fewest: <N extends number>(number: N) => Optional<V, G, K, `{0,${N}}?`>
  }
  between: {
    /** specify a range of times to repeat the previous pattern */
    <Min extends number, Max extends number>(min: Min, max: Max): 0 extends Min ? Optional<V, G, K, `{${Min},${Max}}`> : Repeated<V, G, K, `{${Min},${Max}}`>
    /** match as few times as possible */
    fewest: <Min extends number, Max extends number>(min: Min, max: Max) => 0 extends Min ? Optional<V, G, K, `{${Min},${Max}}?`> : Repeated<V, G, K, `{${Min},${Max}}?`>
  }
}

interface At<out V extends string, out G extends Group[], out T extends TextPart[]> {
  lineStart: () => Input<`^${V}`, G, T, 'other'>
  lineEnd: () => Input<`${V}$`, G, T, 'other'>
}

type ModifierFlag = 'i' | 'm' | 's'

type Modifiers<Flags extends ModifierFlag> = `${'i' extends Flags ? 'i' : ''}${'m' extends Flags ? 'm' : ''}${'s' extends Flags ? 's' : ''}`

export interface Input<
  out V extends string = string,
  out G extends Group[] = Group[],
  out T extends TextPart[] = TextPart[],
  out K extends Shape = Shape,
> {
  /** @internal */
  readonly [KIND]: InputKind
  /** @internal */
  readonly [STATE]: InputState<V, G, T, K>
  /**
   * this  takes a variable number of inputs and adds them as new pattern to the current input, or you can use `and.referenceTo(groupName)` to adds a new pattern referencing to a named group
   * @example
   * exactly('foo').and('bar', maybe('baz')) // => /foobar(?:baz)?/
   * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
   */
  and: And<V, G, T>
  /**
   * this takes a variable number of inputs and provides as an alternative to the current input
   * @example
   * exactly('foo').or('bar', maybe('baz')) // => /foo|bar(?:baz)?/
   * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
   */
  or: <I extends InputSource[]>(...inputs: I) => Input<Alternation<Alternated<I, `|${V}`, G>['value']>, Alternated<I, `|${V}`, G>['groups'], Alternatives<TextOf<T> | AlternativeText<I>>, 'group'>
  /**
   * this takes a variable number of inputs and activate a positive lookbehind. Make sure to check [browser support](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp#browser_compatibility) as not all browsers support lookbehinds (notably Safari)
   * @example
   * exactly('foo').after('bar', maybe('baz')) // => /(?<=bar(?:baz)?)foo/
   * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
   */
  after: <I extends InputSource[]>(...inputs: I) => Input<`(?<=${Sequenced<I>['value']})${V}`, [...Sequenced<I>['groups'], ...G], T, 'other'>
  /**
   * this takes a variable number of inputs and activate a positive lookahead
   * @example
   * exactly('foo').before('bar', maybe('baz')) // => /foo(?=bar(?:baz)?)/
   * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
   */
  before: <I extends InputSource[]>(...inputs: I) => Input<`${V}(?=${Sequenced<I>['value']})`, [...G, ...Sequenced<I>['groups']], T, 'other'>
  /**
   * these takes a variable number of inputs and activate a negative lookbehind. Make sure to check [browser support](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp#browser_compatibility) as not all browsers support lookbehinds (notably Safari)
   * @example
   * exactly('foo').notAfter('bar', maybe('baz')) // => /(?<!bar(?:baz)?)foo/
   * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
   */
  notAfter: <I extends InputSource[]>(...inputs: I) => NotAfter<V, G, T, Sequenced<I>['value'], Sequenced<I>['groups']>
  /**
   * this takes a variable number of inputs and activate a negative lookahead
   * @example
   * exactly('foo').notBefore('bar', maybe('baz')) // => /foo(?!bar(?:baz)?)/
   * @argument inputs - arbitrary number of `string` or `Input`, where `string` will be escaped
   */
  notBefore: <I extends InputSource[]>(...inputs: I) => NotBefore<V, G, T, Sequenced<I>['value'], Sequenced<I>['groups']>
  /** repeat the previous pattern an exact number of times */
  times: Times<V, G, K>
  /**
   * this defines the entire input so far as a named capture group. You will get type safety when using the resulting RegExp with `String.match()`. Alias for `groupedAs`
   * @argument key - the name of the group, typed as a single string literal. A union of names is not supported
   */
  as: <Name extends string>(key: Name) => Named<V, G, T, K, Name>
  /**
   * this defines the entire input so far as a named capture group. You will get type safety when using the resulting RegExp with `String.match()`
   * @argument key - the name of the group, typed as a single string literal. A union of names is not supported
   */
  groupedAs: <Name extends string>(key: Name) => Named<V, G, T, K, Name>
  /**
   * this captures the entire input so far as an anonymous group, including a quantifier that applies to it
   * @example
   * oneOrMore('ab').grouped() // => /((?:ab)+)/
   */
  grouped: () => Captured<V, G, T, K>
  /** this allows you to match beginning/ends of lines with `at.lineStart()` and `at.lineEnd()` */
  at: At<V, G, T>
  optionally: {
    /** this allows you to mark the input so far as optional */
    (): Optional<V, G, K, '?'>
    /** match as few times as possible */
    fewest: () => Optional<V, G, K, '??'>
  }
  /**
   * this turns flags on for the input so far, in a modifier group: `exactly('foo').with(caseInsensitive)` is `(?i:foo)`. Inline modifiers need an engine with ES2025 support. Turning `i` on widens the input and every group inside it to `string`
   * @example
   * exactly('foo').with(multiline, dotAll) // => /(?ms:foo)/
   * @argument flags - `caseInsensitive`, `multiline` or `dotAll`, or their letters
   */
  with: <Flags extends [ModifierFlag, ...ModifierFlag[]]>(...flags: Flags) => 'i' extends Flags[number]
    ? Input<`(?${Modifiers<Flags[number]>}:${V})`, WideGroups<G>, [string], 'atom'>
    : Input<`(?${Modifiers<Flags[number]>}:${V})`, G, T, 'atom'>
  /**
   * this turns flags off for the input so far, in a modifier group: `exactly('foo').without(caseInsensitive)` is `(?-i:foo)`. Inline modifiers need an engine with ES2025 support
   * @example
   * exactly('foo').without(caseInsensitive) // => /(?-i:foo)/
   * @argument flags - `caseInsensitive`, `multiline` or `dotAll`, or their letters
   */
  without: <Flags extends [ModifierFlag, ...ModifierFlag[]]>(...flags: Flags) => Input<`(?-${Modifiers<Flags[number]>}:${V})`, G, T, 'atom'>
  toString: () => string
}

/** Keys the content an input contributes when it is a member of a character class. */
export const SET: unique symbol = Symbol('magic-regexp.set')

/** An input that can be a member of a character class, and the class content it contributes. */
export interface CharSet<out Content extends string = string> {
  readonly [SET]: Content
}

export type CharMember = string | CharSet

/**
 * The nested form of a class: a negated class, and a body that is itself a set expression, contribute
 * the whole class as a member rather than the characters of its body.
 */
type Nested<Content extends string> = Content extends `^${infer Body}`
  ? `[^${Body}]`
  : Content extends `[${string}` ? `[${Content}]` : Content

/**
 * The content that a list of class members contributes: strings are escaped, and inputs
 * contribute the class content they already stand for.
 */
export type Members<M extends unknown[], Content extends string = ''>
  = M extends [infer First, ...infer Rest]
    ? First extends string
      ? Members<Rest, `${Content}${EscapeChar<First>}`>
      : First extends CharSet<infer Member> ? Members<Rest, `${Content}${Member}`> : never
    : M extends [] ? Content : `${Content}${string}`

/** The alternatives of an `orString` call, each escaped and joined with `|` inside the `\q{...}`. */
type ClassStrings<Strings extends unknown[], Alternatives extends string = ''>
  = Strings extends [infer First extends string, ...infer Rest]
    ? ClassStrings<Rest, `${Alternatives}|${EscapeChar<First>}`>
    : number extends Strings['length']
      ? Alternatives extends `|${infer Joined}` ? `${Joined}${string}` : string
      : Alternatives extends `|${infer Joined}` ? Joined : ''

/**
 * A character class built by a set operation, `andChar` or `notChar`. It composes with those two only:
 * `charIn(op, ...)` nests it in another class, which is the way to add characters or strings to it.
 */
export interface CharSetInput<out T extends string> extends Input<`[${T}]`, [], [string], 'atom'>, CharSet<Nested<T>> {
  /**
   * this keeps only the characters that are in every one of `members`. The result is a set
   * expression, so it needs the `v` flag: `charIn.from('a', 'z').andChar('aeiouy')` is `[[a-z]&&[aeiouy]]`
   * @argument members - arbitrary number of `string` or character class inputs, where `string` will be escaped
   */
  andChar: <M extends CharMember[]>(...members: M) => CharSetInput<`[${T}]&&[${Members<M>}]`>
  /**
   * this removes the characters of `members`. The result is a set expression, so it needs the `v`
   * flag: `charIn.from('a', 'z').notChar('aeiou')` is `[[a-z]--[aeiou]]`
   * @argument members - arbitrary number of `string` or character class inputs, where `string` will be escaped
   */
  notChar: <M extends CharMember[]>(...members: M) => CharSetInput<`[${T}]--[${Members<M>}]`>
}

export interface CharInput<out T extends string> extends Input<`[${T}]`, [], [string], 'atom'>, CharSet<Nested<T>> {
  /**
   * this keeps only the characters that are in every one of `members`. The result is a set
   * expression, so it needs the `v` flag: `charIn.from('a', 'z').andChar('aeiouy')` is `[[a-z]&&[aeiouy]]`
   * @argument members - arbitrary number of `string` or character class inputs, where `string` will be escaped
   */
  andChar: <M extends CharMember[]>(...members: M) => CharSetInput<`[${T}]&&[${Members<M>}]`>
  /**
   * this removes the characters of `members`. The result is a set expression, so it needs the `v`
   * flag: `charIn.from('a', 'z').notChar('aeiou')` is `[[a-z]--[aeiou]]`
   * @argument members - arbitrary number of `string` or character class inputs, where `string` will be escaped
   */
  notChar: <M extends CharMember[]>(...members: M) => CharSetInput<`[${T}]--[${Members<M>}]`>
  /**
   * this adds whole strings as alternatives, which needs the `v` flag: `charIn('xyz').orString('abc', 'def')` is `[xyz\q{abc|def}]`
   * @argument strings - arbitrary number of strings, each of which is matched as a sequence of characters
   */
  orString: <S extends string[]>(...strings: S) => CharInput<`${T}\\q{${ClassStrings<S>}}`>
  orChar: (<M extends CharMember[]>(...members: M) => CharInput<`${T}${Members<M>}`>) & Pick<CharInput<T>, 'from'>
  from: <From extends string, To extends string>(charFrom: From, charTo: To) => CharInput<`${T}${EscapeChar<From>}-${EscapeChar<To>}`>
}

/** A Unicode property escape, written as `\p{...}` or, for the negated form, `\P{...}`. */
export interface UnicodeProperty<out Escape extends 'p' | 'P'> {
  <Property extends UnicodeGeneralCategory | UnicodeBinaryProperty | (Escape extends 'p' ? UnicodeStringProperty : never)>(property: Property): Input<`\\${Escape}{${Property}}`, [], [string], 'atom'> & CharSet<`\\${Escape}{${Property}}`>
  <Key extends 'Script' | 'sc' | 'Script_Extensions' | 'scx', Value extends UnicodeScript>(key: Key, value: Value): Input<`\\${Escape}{${Key}=${Value}}`, [], [string], 'atom'> & CharSet<`\\${Escape}{${Key}=${Value}}`>
  <Key extends 'General_Category' | 'gc', Value extends UnicodeGeneralCategory>(key: Key, value: Value): Input<`\\${Escape}{${Key}=${Value}}`, [], [string], 'atom'> & CharSet<`\\${Escape}{${Key}=${Value}}`>
}

function modifierFlags(flags: string[]) {
  const modifier = [...'ims'].filter(flag => flags.includes(flag)).join('')
  if (!modifier)
    throw new TypeError('a modifier group needs one of the flags `i`, `m` or `s`')
  return modifier
}

export function kindOf(input: InputArgument): InputKind {
  return input[KIND]
}

/** Builds an input without static types, for callers that declare their own return type. */
export function buildInput(s: string | InputArgument, kind: InputKind = 'other'): any {
  const rewritable = kind !== 'other'

  const unwrapped = () => rewritable
    ? `${s}`.replace(GROUPED_AS_REPLACE_RE, '$1$2')
    : `${s}`

  const groupedAsFn = (key: string) => buildInput(`(?<${key}>${unwrapped()})`, 'atom')

  const quantified = (quantifier: string) =>
    buildInput(`${wrap(`${s}`, kind)}${quantifier}`, 'quantified')

  return {
    [KIND]: kind,
    toString: () => s.toString(),
    and: Object.assign((...inputs: InputSource[]) => buildInput(`${s}${joinSources(inputs)}`), {
      referenceTo: (groupName: string) => buildInput(`${s}\\k<${groupName}>`),
    }),
    or: (...inputs: InputSource[]) => buildInput(
      inputs.length
        ? `(?:${s}|${inputs.map(v => joinSources([v])).join('|')})`
        : `(?:${s})`,
      'atom',
    ),
    after: (...input: InputSource[]) => buildInput(`(?<=${joinSources(input)})${s}`),
    before: (...input: InputSource[]) => buildInput(`${s}(?=${joinSources(input)})`),
    notAfter: (...input: InputSource[]) => buildInput(`(?<!${joinSources(input)})${s}`),
    notBefore: (...input: InputSource[]) => buildInput(`${s}(?!${joinSources(input)})`),
    times: Object.assign((number: number) => quantified(`{${number}}`), {
      any: Object.assign(
        () => quantified('*'),
        {
          fewest: () => quantified('*?'),
        },
      ),
      atLeast: Object.assign((min: number) => quantified(`{${min},}`), {
        fewest: (min: number) => quantified(`{${min},}?`),
      }),
      atMost: Object.assign((max: number) => quantified(`{0,${max}}`), {
        fewest: (max: number) => quantified(`{0,${max}}?`),
      }),
      between: Object.assign((min: number, max: number) => quantified(`{${min},${max}}`), {
        fewest: (min: number, max: number) => quantified(`{${min},${max}}?`),
      }),
    }),
    optionally: Object.assign(
      () => quantified('?'),
      {
        fewest: () => quantified('??'),
      },
    ),
    as: groupedAsFn,
    groupedAs: groupedAsFn,
    grouped: () =>
      buildInput(`(${unwrapped()})`, 'atom'),
    at: {
      lineStart: () => buildInput(`^${s}`),
      lineEnd: () => buildInput(`${s}$`),
    },
    with: (...flags: string[]) => buildInput(`(?${modifierFlags(flags)}:${s})`, 'atom'),
    without: (...flags: string[]) => buildInput(`(?-${modifierFlags(flags)}:${s})`, 'atom'),
  }
}

export function createInput<I extends AnyInput>(input: I): I
export function createInput<Value extends string, Kind extends InputKind = 'other'>(value: Value, kind?: Kind): Input<Value, [], [string], Kind>
export function createInput(s: string | InputArgument, kind?: InputKind) {
  return typeof s === 'string'
    ? buildInput(s, kind)
    : s
}
