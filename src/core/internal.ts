import type { EscapeChar } from './types/escape'
import type { Group, GroupNames, OptionalGroups, UnmatchedGroups } from './types/groups'
import type { Alternated, AlternativeText, AnyInput, InputSource, InputState, Sequenced } from './types/sources'
import type { Alternatives, TextOf, TextPart } from './types/text'
import type { InputKind, Shape } from './wrap'

import { joinSources } from './escape'
import { wrap } from './wrap'

const GROUPED_AS_REPLACE_RE = /^(?:\(\?:(.+)\)|(.+))$/s
const GROUPED_REPLACE_RE = /^(?:\(\?:(.+)\)([?+*]|\{[\d,]+\})?|(.+))$/s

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

type Repeat<V extends string, G extends Group[], K extends Shape, Quantifier extends string, Min extends number>
  = 0 extends Min ? Optional<V, G, K, Quantifier> : Repeated<V, G, K, Quantifier>

/** A named group replaces the non-capturing group that already encloses the whole value. */
type Named<V extends string, G extends Group[], T extends TextPart[], K extends Shape, Name extends string>
  = K extends 'group'
    ? Input<V extends `(?:${infer S})` ? `(?<${Name}>${S})` : `(?<${Name}>${V})`, [[Name, TextOf<T>], ...G], T, 'atom'>
    : Input<`(?<${Name}>${V})`, [[Name, TextOf<T>], ...G], T, 'atom'>

/**
 * A capture group replaces a non-capturing group and leaves its quantifier
 * outside the capture, so a match can leave it unset when that quantifier
 * allows zero repetitions.
 */
type Captured<V extends string, G extends Group[], T extends TextPart[], K extends Shape>
  = K extends 'group'
    ? Input<Capture<V>, [[null, TextOf<T>], ...G], T, 'atom'>
    : K extends 'repeated'
      ? Input<Capture<V>, [[null, TextOf<T>], ...G], T, 'quantified'>
      : K extends 'optional'
        ? Input<Capture<V>, [[null, TextOf<T> | undefined], ...G], T, 'quantified'>
        : K extends 'quantified'
          ? Input<`(${V})`, [[null, TextOf<T>], ...G], T, 'quantified'>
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

interface And<V extends string, G extends Group[], T extends TextPart[]> {
  <I extends InputSource[]>(...inputs: I): Input<`${V}${Sequenced<I>['value']}`, [...G, ...Sequenced<I>['groups']], [...T, ...Sequenced<I>['text']], 'other'>
  /** this adds a new pattern to the current input, with the pattern reference to a named group. */
  referenceTo: <N extends GroupNames<G>>(groupName: N) => Input<`${V}\\k<${N}>`, G, [...T, string], 'other'>
}

interface Times<V extends string, G extends Group[], K extends Shape> {
  <N extends number>(number: N): Repeat<V, G, K, `{${N}}`, N>
  /** specify that the expression can repeat any number of times, _including none_ */
  any: () => Optional<V, G, K, '*'>
  /** specify that the expression must occur at least `N` times */
  atLeast: <N extends number>(number: N) => Repeat<V, G, K, `{${N},}`, N>
  /** specify that the expression must occur at most `N` times */
  atMost: <N extends number>(number: N) => Optional<V, G, K, `{0,${N}}`>
  /** specify a range of times to repeat the previous pattern */
  between: <Min extends number, Max extends number>(min: Min, max: Max) => Repeat<V, G, K, `{${Min},${Max}}`, Min>
}

interface At<V extends string, G extends Group[], T extends TextPart[]> {
  lineStart: () => Input<`^${V}`, G, T, 'other'>
  lineEnd: () => Input<`${V}$`, G, T, 'other'>
}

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
  /** this capture the entire input so far as an anonymous group */
  grouped: () => Captured<V, G, T, K>
  /** this allows you to match beginning/ends of lines with `at.lineStart()` and `at.lineEnd()` */
  at: At<V, G, T>
  /** this allows you to mark the input so far as optional */
  optionally: () => Optional<V, G, K, '?'>
  toString: () => string
}

export interface CharInput<out T extends string> extends Input<`[${T}]`, [], [string], 'atom'> {
  orChar: (<Or extends string>(chars: Or) => CharInput<`${T}${EscapeChar<Or>}`>) & CharInput<T>
  from: <From extends string, To extends string>(charFrom: From, charTo: To) => CharInput<`${T}${EscapeChar<From>}-${EscapeChar<To>}`>
}

export function kindOf(input: AnyInput): InputKind {
  return input[KIND]
}

/** Builds an input without static types, for callers that declare their own return type. */
export function buildInput(s: string | AnyInput, kind: InputKind = 'other'): any {
  const rewritable = kind !== 'other'

  const groupedAsFn = (key: string) =>
    buildInput(`(?<${key}>${rewritable
      ? `${s}`.replace(GROUPED_AS_REPLACE_RE, '$1$2')
      : s})`, 'atom')

  const quantified = (quantifier: string) =>
    buildInput(`${wrap(`${s}`, kind)}${quantifier}`, 'quantified')

  return {
    [KIND]: kind,
    toString: () => s.toString(),
    and: Object.assign((...inputs: InputSource[]) => buildInput(`${s}${joinSources(inputs)}`), {
      referenceTo: (groupName: string) => buildInput(`${s}\\k<${groupName}>`),
    }),
    or: (...inputs: InputSource[]) => buildInput(`(?:${s}|${inputs.map(v => joinSources([v])).join('|')})`, 'atom'),
    after: (...input: InputSource[]) => buildInput(`(?<=${joinSources(input)})${s}`),
    before: (...input: InputSource[]) => buildInput(`${s}(?=${joinSources(input)})`),
    notAfter: (...input: InputSource[]) => buildInput(`(?<!${joinSources(input)})${s}`),
    notBefore: (...input: InputSource[]) => buildInput(`${s}(?!${joinSources(input)})`),
    times: Object.assign((number: number) => quantified(`{${number}}`), {
      any: () => quantified('*'),
      atLeast: (min: number) => quantified(`{${min},}`),
      atMost: (max: number) => quantified(`{0,${max}}`),
      between: (min: number, max: number) => quantified(`{${min},${max}}`),
    }),
    optionally: () => quantified('?'),
    as: groupedAsFn,
    groupedAs: groupedAsFn,
    grouped: () => {
      const value = rewritable
        ? `${s}`.replace(GROUPED_REPLACE_RE, '($1$3)$2')
        : `(${s})`
      return buildInput(value, kind === 'quantified'
        ? 'quantified'
        : 'atom')
    },
    at: {
      lineStart: () => buildInput(`^${s}`),
      lineEnd: () => buildInput(`${s}$`),
    },
  }
}

export function createInput<I extends AnyInput>(input: I): I
export function createInput<Value extends string, Kind extends InputKind = 'other'>(value: Value, kind?: Kind): Input<Value, [], [string], Kind>
export function createInput(s: string | AnyInput, kind?: InputKind) {
  return typeof s === 'string'
    ? buildInput(s, kind)
    : buildInput(s, kind ?? s[KIND])
}
