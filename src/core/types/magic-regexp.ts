import type { Flag } from '../flags'
import type { Captures, Group, GroupNames } from './groups'
import type { TextPart } from './text'

/** Keys the type-only state of a `MagicRegExp`. No regular expression has this property at runtime. */
export declare const MAGIC: unique symbol

export interface MagicRegExpState<out Value extends string = string, out Groups extends Group[] = Group[], out Flags extends Flag = Flag, out Text extends TextPart[] = TextPart[]> {
  value: Value
  groups: Groups
  flags: Flags
  text: Text
}

export interface AnyMagicRegExp {
  /** @internal */
  readonly [MAGIC]: MagicRegExpState
}

export interface NonGlobalMagicRegExp {
  /** @internal */
  readonly [MAGIC]: MagicRegExpState<string, Group[], Exclude<Flag, 'g'>>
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
  ? [GroupNames<Groups>] extends [never] ? undefined : { [E in Groups[number] as E[0] & string]: E[1] }
  : never

/** Reading past the last capture group of a pattern whose groups are all known is `never`. */
interface OutOfRange {
  readonly [index: number]: never
}

type Match<Groups extends Group[]>
  = readonly [string, ...Captures<Groups>]
    & MatchProperties<Groups>
    & (number extends Groups['length'] ? unknown : OutOfRange)

/**
 * The result of a match with a `MagicRegExp`. When the pattern is typed as a
 * union of patterns, `groups` is typed for each member of the union. A capture
 * read by index is typed from the members that have a group at that index.
 */
export type MagicRegExpMatchArray<R extends AnyMagicRegExp> = Match<R[typeof MAGIC]['groups']>

export type MatchResult<R extends AnyMagicRegExp>
  = R[typeof MAGIC]['flags'] extends Exclude<Flag, 'g'>
    ? MagicRegExpMatchArray<R> | null
    : Flag extends R[typeof MAGIC]['flags']
      ? MagicRegExpMatchArray<R> | string[] | null
      : string[] | null

export type Replacer<R extends AnyMagicRegExp> = (...args: ReplacerArguments<R[typeof MAGIC]['groups']>) => string

type ReplacerArguments<Groups extends Group[]> = [GroupNames<Groups>] extends [never]
  ? [match: string, ...captures: Captures<Groups>, offset: number, input: string]
  : [match: string, ...captures: Captures<Groups>, offset: number, input: string, groups: { [E in Groups[number] as E[0] & string]: E[1] }]
