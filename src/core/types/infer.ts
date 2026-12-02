import type { Input, STATE } from '../internal'
import type { Group, NamedGroups } from './groups'
import type { AnyMagicRegExp, MAGIC, MagicRegExp } from './magic-regexp'
import type { AnyInput } from './sources'
import type { TextPart } from './text'

/**
 * Joins `Part` after `Text`. A template literal type gives the first of two
 * adjacent placeholders exactly one character, so a part that starts with a
 * placeholder cannot follow text that already ends with one: the text is kept
 * as it is, and its trailing placeholder covers what the part adds.
 */
type Append<Text extends string, Part extends string> = `\0${Part}` extends Part
  ? Text extends unknown
    ? `${Text}\0` extends Text ? Text : `${Text}${Part}`
    : never
  : `${Text}${Part}`

/**
 * The text of a list of parts in full: literal parts are kept wherever they are
 * known, a later alternation widens to `string`, and a list that is not a tuple
 * of parts gives `string`.
 */
type Fold<Parts extends TextPart[], Text extends string = '', Widened extends boolean = false>
  = Parts extends [infer Part, ...infer Rest extends TextPart[]]
    ? Part extends string
      ? Fold<Rest, Append<Text, Part>, Widened>
      : Part extends [infer Alternatives extends string]
        ? Fold<Rest, Append<Text, Widened extends true ? string : Alternatives>, true>
        : never
    : Parts extends [] ? Text : string

/**
 * The text a pattern matches, with every part evaluated: the literal text
 * wherever it is known and `${string}` where it is not.
 *
 * @example
 * const email = exactly(oneOrMore(letter), '@', oneOrMore(letter), '.', oneOrMore(letter))
 * type Email = InferString<typeof email> // `${string}@${string}.${string}`
 *
 * It describes the text of a match, not the strings `test` accepts: anchors and
 * lookarounds do not appear in it.
 */
export type InferString<Source extends Input | MagicRegExp>
  = Source extends AnyInput
    ? Fold<Source[typeof STATE]['text']>
    : Source extends AnyMagicRegExp ? Fold<Source[typeof MAGIC]['text']> : never

/** The named groups of each member when `Groups` is a union. */
type EachNamedGroups<Groups extends Group[]> = Groups extends unknown ? NamedGroups<Groups> : never

/**
 * The named groups a pattern captures, as an object type, and `{}` when it has
 * no named group.
 *
 * @example
 * const version = createRegExp(exactly(oneOrMore(digit).groupedAs('major'), '.', oneOrMore(digit).groupedAs('minor')))
 * type Groups = InferGroups<typeof version> // { major: string, minor: string }
 */
export type InferGroups<Source extends Input | MagicRegExp>
  = Source extends AnyInput
    ? EachNamedGroups<Source[typeof STATE]['groups']>
    : Source extends AnyMagicRegExp ? EachNamedGroups<Source[typeof MAGIC]['groups']> : never
