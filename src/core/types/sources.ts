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
  readonly [KIND]: InputKind
  /** @internal */
  readonly [STATE]: InputState
  toString: () => string
}

/**
 * An input as an argument. Its state is `unknown`, so that a generic call nested
 * in an argument list has nothing to infer from it.
 */
export interface InputArgument {
  /** @internal */
  readonly [KIND]: InputKind
  /** @internal */
  readonly [STATE]: unknown
  toString: () => string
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

/** Joins inputs into one sequence. A lone input needs no joining. */
export type Sequenced<Inputs extends InputSource[]> = Inputs extends [string]
  ? Sequence<EscapeExact<Inputs[0]>, [], Inputs>
  : Inputs extends [AnyInput]
    ? Inputs[0][typeof STATE]
    : Join<Inputs, '', [], []>

interface Alternates<out V extends string, out G extends Group[]> {
  value: V
  groups: G
}

/**
 * The value (each alternative prefixed with `|`) and groups of a list of
 * alternatives. Every group is optional, because a match takes one alternative only.
 */
export type Alternated<Inputs extends unknown[], V extends string, G extends Group[]>
  = Inputs extends [infer First, ...infer Rest]
    ? First extends string
      ? Alternated<Rest, `${V}|${EscapeExact<First>}`, G>
      : First extends AnyInput
        ? Alternated<Rest, `${V}|${First[typeof STATE]['value']}`, [...G, ...First[typeof STATE]['groups']]>
        : never
    : Inputs extends []
      ? Alternates<V, OptionalGroups<G>>
      : Inputs extends string[]
        ? Alternates<`${V}|${string}`, OptionalGroups<G>>
        : Alternates<`${V}|${string}`, OptionalGroups<[...G, ...Group[]]>>

export type AlternativeText<Inputs extends InputSource[]> = Inputs extends string[]
  ? Inputs[number]
  : TextOfSource<Inputs[number]>

type TextOfSource<Source> = Source extends string
  ? Source
  : Source extends AnyInput ? TextOf<Source[typeof STATE]['text']> : never

export type JoinValues<Inputs extends InputSource[]> = Sequenced<Inputs>['value']

export type MapToGroups<Inputs extends InputSource[]> = GroupNames<Sequenced<Inputs>['groups']>
