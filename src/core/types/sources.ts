import type { KIND, STATE } from '../internal'
import type { InputKind, Shape } from '../wrap'
import type { EscapeExact } from './escape'
import type { Group, GroupNames, OptionalGroups } from './groups'
import type { TextOf, TextPart } from './text'

export interface Sequence<out V extends string = string, out G extends Group[] = Group[], out T extends TextPart[] = TextPart[]> {
  value: V
  groups: G
  text: T
}

export interface InputState<out V extends string = string, out G extends Group[] = Group[], out T extends TextPart[] = TextPart[], out K extends Shape = Shape> extends Sequence<V, G, T> {
  shape: K
}

export interface AnyInput {
  /** @internal */
  readonly [STATE]: InputState
}

/**
 * An input as an argument. It has the kind of an input only, so that a generic call
 * nested in an argument list has nothing to infer from it.
 */
export interface InputArgument {
  /** @internal */
  readonly [KIND]: InputKind
}

export type InputSource = string | InputArgument

type Join<Inputs extends unknown[], V extends string, G extends Group[], T extends TextPart[]>
  = Inputs extends [infer First, ...infer Rest]
    ? First extends string
      ? Join<Rest, `${V}${EscapeExact<First>}`, G, [...T, First]>
      : First extends AnyInput
        ? Join<Rest, `${V}${First[typeof STATE]['value']}`, [...G, ...First[typeof STATE]['groups']], [...T, ...First[typeof STATE]['text']]>
        : never
    : Inputs extends []
      ? Sequence<V, G, T>
      : Inputs extends string[]
        ? Sequence<`${V}${string}`, G, [...T, string]>
        : Sequence<`${V}${string}`, [...G, ...Group[]], [...T, string]>

type Part<Source> = Source extends string
  ? Sequence<EscapeExact<Source>, [], [Source]>
  : Source extends AnyInput ? Source[typeof STATE] : never

type Joined2<A extends Sequence, B extends Sequence> = A extends unknown ? Sequence<`${A['value']}${B['value']}`, [...A['groups'], ...B['groups']], [...A['text'], ...B['text']]> : never
type Joined3<A extends Sequence, B extends Sequence, C extends Sequence> = A extends unknown ? Sequence<`${A['value']}${B['value']}${C['value']}`, [...A['groups'], ...B['groups'], ...C['groups']], [...A['text'], ...B['text'], ...C['text']]> : never
type Joined4<A extends Sequence, B extends Sequence, C extends Sequence, D extends Sequence> = A extends unknown ? Sequence<`${A['value']}${B['value']}${C['value']}${D['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups']], [...A['text'], ...B['text'], ...C['text'], ...D['text']]> : never
type Joined5<A extends Sequence, B extends Sequence, C extends Sequence, D extends Sequence, E extends Sequence> = A extends unknown ? Sequence<`${A['value']}${B['value']}${C['value']}${D['value']}${E['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups'], ...E['groups']], [...A['text'], ...B['text'], ...C['text'], ...D['text'], ...E['text']]> : never
type Joined6<A extends Sequence, B extends Sequence, C extends Sequence, D extends Sequence, E extends Sequence, F extends Sequence> = A extends unknown ? Sequence<`${A['value']}${B['value']}${C['value']}${D['value']}${E['value']}${F['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups'], ...E['groups'], ...F['groups']], [...A['text'], ...B['text'], ...C['text'], ...D['text'], ...E['text'], ...F['text']]> : never
type Joined7<A extends Sequence, B extends Sequence, C extends Sequence, D extends Sequence, E extends Sequence, F extends Sequence, G extends Sequence> = A extends unknown ? Sequence<`${A['value']}${B['value']}${C['value']}${D['value']}${E['value']}${F['value']}${G['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups'], ...E['groups'], ...F['groups'], ...G['groups']], [...A['text'], ...B['text'], ...C['text'], ...D['text'], ...E['text'], ...F['text'], ...G['text']]> : never
type Joined8<A extends Sequence, B extends Sequence, C extends Sequence, D extends Sequence, E extends Sequence, F extends Sequence, G extends Sequence, H extends Sequence> = A extends unknown ? Sequence<`${A['value']}${B['value']}${C['value']}${D['value']}${E['value']}${F['value']}${G['value']}${H['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups'], ...E['groups'], ...F['groups'], ...G['groups'], ...H['groups']], [...A['text'], ...B['text'], ...C['text'], ...D['text'], ...E['text'], ...F['text'], ...G['text'], ...H['text']]> : never

interface Sequences<I extends unknown[]> {
  0: Sequence<'', [], []>
  1: Part<I[0]>
  2: Joined2<Part<I[0]>, Part<I[1]>>
  3: Joined3<Part<I[0]>, Part<I[1]>, Part<I[2]>>
  4: Joined4<Part<I[0]>, Part<I[1]>, Part<I[2]>, Part<I[3]>>
  5: Joined5<Part<I[0]>, Part<I[1]>, Part<I[2]>, Part<I[3]>, Part<I[4]>>
  6: Joined6<Part<I[0]>, Part<I[1]>, Part<I[2]>, Part<I[3]>, Part<I[4]>, Part<I[5]>>
  7: Joined7<Part<I[0]>, Part<I[1]>, Part<I[2]>, Part<I[3]>, Part<I[4]>, Part<I[5]>, Part<I[6]>>
  8: Joined8<Part<I[0]>, Part<I[1]>, Part<I[2]>, Part<I[3]>, Part<I[4]>, Part<I[5]>, Part<I[6]>, Part<I[7]>>
}

/** Joins inputs into one sequence. A lone input needs no joining, except one left over after the first eight, which is a part like the others. */
export type Sequenced<Inputs extends InputSource[]> = Inputs extends [string]
  ? Sequence<EscapeExact<Inputs[0]>, [], Inputs>
  : Inputs extends [AnyInput]
    ? Inputs[0][typeof STATE]
    : number extends Inputs['length']
      ? Join<Inputs, '', [], []>
      : Inputs['length'] extends keyof Sequences<Inputs>
        ? Sequences<Inputs>[Inputs['length']]
        : Inputs extends [infer A, infer B, infer C, infer D, infer E, infer F, infer G, infer H, ...infer Rest extends InputSource[]]
          ? Joined2<Joined8<Part<A>, Part<B>, Part<C>, Part<D>, Part<E>, Part<F>, Part<G>, Part<H>>, Rest extends [infer Last] ? Part<Last> : Sequenced<Rest>>
          : never

interface Alternates<out V extends string = string, out G extends Group[] = Group[]> {
  value: V
  groups: G
}

type AlternatedList<Inputs extends unknown[], V extends string, G extends Group[]>
  = Inputs extends [infer First, ...infer Rest]
    ? First extends string
      ? AlternatedList<Rest, `${V}|${EscapeExact<First>}`, G>
      : First extends AnyInput
        ? AlternatedList<Rest, `${V}|${First[typeof STATE]['value']}`, [...G, ...First[typeof STATE]['groups']]>
        : never
    : Inputs extends []
      ? Alternates<V, OptionalGroups<G>>
      : Inputs extends string[]
        ? Alternates<`${V}|${string}`, OptionalGroups<G>>
        : Alternates<`${V}|${string}`, OptionalGroups<[...G, ...Group[]]>>

type Choice<Source> = Source extends string
  ? Alternates<`|${EscapeExact<Source>}`, []>
  : Source extends AnyInput ? Alternates<`|${Source[typeof STATE]['value']}`, Source[typeof STATE]['groups']> : never

type Merged2<A extends Alternates, B extends Alternates> = A extends unknown ? Alternates<`${A['value']}${B['value']}`, [...A['groups'], ...B['groups']]> : never
type Merged3<A extends Alternates, B extends Alternates, C extends Alternates> = A extends unknown ? Alternates<`${A['value']}${B['value']}${C['value']}`, [...A['groups'], ...B['groups'], ...C['groups']]> : never
type Merged4<A extends Alternates, B extends Alternates, C extends Alternates, D extends Alternates> = A extends unknown ? Alternates<`${A['value']}${B['value']}${C['value']}${D['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups']]> : never
type Merged5<A extends Alternates, B extends Alternates, C extends Alternates, D extends Alternates, E extends Alternates> = A extends unknown ? Alternates<`${A['value']}${B['value']}${C['value']}${D['value']}${E['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups'], ...E['groups']]> : never
type Merged6<A extends Alternates, B extends Alternates, C extends Alternates, D extends Alternates, E extends Alternates, F extends Alternates> = A extends unknown ? Alternates<`${A['value']}${B['value']}${C['value']}${D['value']}${E['value']}${F['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups'], ...E['groups'], ...F['groups']]> : never
type Merged7<A extends Alternates, B extends Alternates, C extends Alternates, D extends Alternates, E extends Alternates, F extends Alternates, G extends Alternates> = A extends unknown ? Alternates<`${A['value']}${B['value']}${C['value']}${D['value']}${E['value']}${F['value']}${G['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups'], ...E['groups'], ...F['groups'], ...G['groups']]> : never
type Merged8<A extends Alternates, B extends Alternates, C extends Alternates, D extends Alternates, E extends Alternates, F extends Alternates, G extends Alternates, H extends Alternates> = A extends unknown ? Alternates<`${A['value']}${B['value']}${C['value']}${D['value']}${E['value']}${F['value']}${G['value']}${H['value']}`, [...A['groups'], ...B['groups'], ...C['groups'], ...D['groups'], ...E['groups'], ...F['groups'], ...G['groups'], ...H['groups']]> : never

interface Choices<I extends unknown[]> {
  0: Alternates<'', []>
  1: Choice<I[0]>
  2: Merged2<Choice<I[0]>, Choice<I[1]>>
  3: Merged3<Choice<I[0]>, Choice<I[1]>, Choice<I[2]>>
  4: Merged4<Choice<I[0]>, Choice<I[1]>, Choice<I[2]>, Choice<I[3]>>
  5: Merged5<Choice<I[0]>, Choice<I[1]>, Choice<I[2]>, Choice<I[3]>, Choice<I[4]>>
  6: Merged6<Choice<I[0]>, Choice<I[1]>, Choice<I[2]>, Choice<I[3]>, Choice<I[4]>, Choice<I[5]>>
  7: Merged7<Choice<I[0]>, Choice<I[1]>, Choice<I[2]>, Choice<I[3]>, Choice<I[4]>, Choice<I[5]>, Choice<I[6]>>
  8: Merged8<Choice<I[0]>, Choice<I[1]>, Choice<I[2]>, Choice<I[3]>, Choice<I[4]>, Choice<I[5]>, Choice<I[6]>, Choice<I[7]>>
}

type Chosen<Inputs extends unknown[]> = Inputs['length'] extends keyof Choices<Inputs>
  ? Choices<Inputs>[Inputs['length']]
  : Inputs extends [infer A, infer B, infer C, infer D, infer E, infer F, infer G, infer H, ...infer Rest]
    ? Merged2<Merged8<Choice<A>, Choice<B>, Choice<C>, Choice<D>, Choice<E>, Choice<F>, Choice<G>, Choice<H>>, Chosen<Rest>>
    : never

interface Words<I extends string[]> {
  0: ''
  1: `|${EscapeExact<I[0]>}`
  2: `|${EscapeExact<I[0]>}|${EscapeExact<I[1]>}`
  3: `|${EscapeExact<I[0]>}|${EscapeExact<I[1]>}|${EscapeExact<I[2]>}`
  4: `|${EscapeExact<I[0]>}|${EscapeExact<I[1]>}|${EscapeExact<I[2]>}|${EscapeExact<I[3]>}`
  5: `|${EscapeExact<I[0]>}|${EscapeExact<I[1]>}|${EscapeExact<I[2]>}|${EscapeExact<I[3]>}|${EscapeExact<I[4]>}`
  6: `|${EscapeExact<I[0]>}|${EscapeExact<I[1]>}|${EscapeExact<I[2]>}|${EscapeExact<I[3]>}|${EscapeExact<I[4]>}|${EscapeExact<I[5]>}`
  7: `|${EscapeExact<I[0]>}|${EscapeExact<I[1]>}|${EscapeExact<I[2]>}|${EscapeExact<I[3]>}|${EscapeExact<I[4]>}|${EscapeExact<I[5]>}|${EscapeExact<I[6]>}`
  8: `|${EscapeExact<I[0]>}|${EscapeExact<I[1]>}|${EscapeExact<I[2]>}|${EscapeExact<I[3]>}|${EscapeExact<I[4]>}|${EscapeExact<I[5]>}|${EscapeExact<I[6]>}|${EscapeExact<I[7]>}`
}

type Worded<I extends string[]> = I['length'] extends keyof Words<I>
  ? Words<I>[I['length']]
  : I extends [infer A extends string, infer B extends string, infer C extends string, infer D extends string, infer E extends string, infer F extends string, infer G extends string, infer H extends string, ...infer Rest extends string[]]
    ? `|${EscapeExact<A>}|${EscapeExact<B>}|${EscapeExact<C>}|${EscapeExact<D>}|${EscapeExact<E>}|${EscapeExact<F>}|${EscapeExact<G>}|${EscapeExact<H>}${Worded<Rest>}`
    : never

/** One `Alternates` for each member of `V`, and none when it is `never`. */
type WordAlternates<V extends string, G extends Group[]> = V extends unknown ? Alternates<V, OptionalGroups<G>> : never

/**
 * The value (each alternative prefixed with `|`) and groups of a list of
 * alternatives. Every group is optional, because a match takes one alternative only. A list
 * with an `any` in it is walked, because it also matches `string[]`.
 */
export type Alternated<Inputs extends unknown[], V extends string, G extends Group[]> = Inputs extends []
  ? Alternates<V, OptionalGroups<G>>
  : number extends Inputs['length']
    ? AlternatedList<Inputs, V, G>
    : Inputs extends string[]
      ? unknown extends Inputs[number] ? AlternatedList<Inputs, V, G> : WordAlternates<`${V}${Worded<Inputs>}`, G>
      : Inputs['length'] extends 1 | 2 | 3
        ? AlternatedList<Inputs, V, G>
        : Alternates<`${V}${Chosen<Inputs>['value']}`, OptionalGroups<[...G, ...Chosen<Inputs>['groups']]>>

export type AlternativeText<Inputs extends InputSource[]> = Inputs extends string[]
  ? Inputs[number]
  : TextOfSource<Inputs[number]>

type TextOfSource<Source> = Source extends string
  ? Source
  : Source extends AnyInput ? TextOf<Source[typeof STATE]['text']> : never

export type JoinValues<Inputs extends InputSource[]> = Sequenced<Inputs>['value']

export type MapToGroups<Inputs extends InputSource[]> = GroupNames<Sequenced<Inputs>['groups']>
