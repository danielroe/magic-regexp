import type { Flag } from '../flags'
import type { Captures, Group, GroupNames, NamedGroups } from './groups'
import type { TextPart } from './text'

/** Keys the type-only state of a `MagicRegExp`. No regular expression has this property at runtime. */
export declare const MAGIC: unique symbol

export interface MagicRegExpState<out Value extends string = string, out Groups extends Group[] = Group[], out Flags extends Flag = Flag, out Text extends TextPart[] = TextPart[]> {
  value: Value
  groups: Groups
  flags: Flags
  text: Text
}

type NonGlobalFlag = 'd' | 'i' | 'm' | 's' | 'u' | 'v' | 'y'

export interface AnyMagicRegExp {
  /** @internal */
  readonly [MAGIC]: MagicRegExpState
}

export interface NonGlobalMagicRegExp {
  /** @internal */
  readonly [MAGIC]: MagicRegExpState<string, Group[], NonGlobalFlag>
}

export interface MagicRegExp<
  out Value extends string = string,
  out Groups extends Group[] = Group[],
  out Flags extends Flag = Flag,
  out Text extends TextPart[] = TextPart[],
> extends RegExp {
  /** @internal */
  readonly [MAGIC]: MagicRegExpState<Value, Groups, Flags, Text>
  exec<R extends AnyMagicRegExp>(this: R, string: string): MagicRegExpMatchArray<R> | null
  exec(string: string): RegExpExecArray | null
  /** @deprecated A global or sticky regular expression remembers where its last match ended, so `test` can return different results for the same string. Use a fresh regular expression, reset `lastIndex`, or `String.prototype.match` on a global regex. */
  test<R extends AnyMagicRegExp>(this: Stateful<R>, string: string): boolean
  test(string: string): boolean
}

/** Narrows `R` to the regexes whose `test` is stateful: the flags are known and include `g` or `y`. */
type Stateful<R extends AnyMagicRegExp> = Flag extends R[typeof MAGIC]['flags']
  ? never
  : [Extract<R[typeof MAGIC]['flags'], 'g' | 'y'>] extends [never] ? never : R

interface MatchProperties<Groups extends Group[]> {
  index: number
  input: string
  groups: NamedCaptures<Groups>
}

/** The named groups of a match, worked out for each member when `Groups` is a union. */
type NamedCaptures<Groups extends Group[]> = Groups extends unknown
  ? [GroupNames<Groups>] extends [never] ? undefined : NamedGroups<Groups>
  : never

/** Reading past the last capture group of a pattern whose groups are all known is `never`. */
interface OutOfRange {
  readonly [index: number]: never
}

/** A group that a match can leave unset has no range either. */
type Range<Text> = undefined extends Text ? [number, number] | undefined : [number, number]

type CaptureRanges<Groups extends Group[]> = { [I in keyof Groups]: Range<Groups[I][1]> }

/** The named ranges of `indices`, worked out for each member when `Groups` is a union. */
type NamedRanges<Groups extends Group[]> = Groups extends unknown
  ? [GroupNames<Groups>] extends [never] ? undefined : { [E in Groups[number] as E[0] & string]: Range<E[1]> }
  : never

/** The `indices` of a match made with the `d` flag: the whole match, then one range per capture group. */
interface MatchIndices<Groups extends Group[]> {
  readonly indices: readonly [[number, number], ...CaptureRanges<Groups>] & { groups: NamedRanges<Groups> }
}

/** `indices`, worked out for each member when `R` is a union, as only the members with `d` have it. */
type Indices<R extends AnyMagicRegExp> = R extends unknown
  ? 'd' extends R[typeof MAGIC]['flags'] ? MatchIndices<R[typeof MAGIC]['groups']> : unknown
  : never

type Match<Groups extends Group[], Flags extends Flag, R extends AnyMagicRegExp>
  = readonly [string, ...Captures<Groups>]
    & MatchProperties<Groups>
    // `indices` needs `d`, and a pattern typed without flags may have none.
    & ('d' extends Flags ? Flag extends Flags ? unknown : Indices<R> : unknown)
    & (number extends Groups['length'] ? unknown : OutOfRange)

/**
 * The result of a match with a `MagicRegExp`. When the pattern is typed as a
 * union of patterns, `groups` is typed for each member of the union. A capture
 * read by index is typed from the members that have a group at that index.
 * `indices` is there when the pattern is typed with the `d` flag, with one range
 * per capture group, `undefined` where a match can leave the group unset.
 */
export type MagicRegExpMatchArray<R extends AnyMagicRegExp> = Match<R[typeof MAGIC]['groups'], R[typeof MAGIC]['flags'], R>

export type MatchResult<R extends AnyMagicRegExp>
  = R[typeof MAGIC]['flags'] extends NonGlobalFlag
    ? MagicRegExpMatchArray<R> | null
    : Flag extends R[typeof MAGIC]['flags']
      ? MagicRegExpMatchArray<R> | string[] | null
      : string[] | null

export type Replacer<R extends AnyMagicRegExp> = (...args: ReplacerArguments<R[typeof MAGIC]['groups']>) => string

type ReplacerArguments<Groups extends Group[]> = [GroupNames<Groups>] extends [never]
  ? [match: string, ...captures: Captures<Groups>, offset: number, input: string]
  : [match: string, ...captures: Captures<Groups>, offset: number, input: string, groups: { [E in Groups[number] as E[0] & string]: E[1] }]
