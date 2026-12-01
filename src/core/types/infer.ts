import type { Input, STATE } from '../internal'
import type { AnyMagicRegExp, MAGIC, MagicRegExp } from './magic-regexp'
import type { AnyInput } from './sources'
import type { TextPart } from './text'

/**
 * Joins `Part` after `Text`. A template literal type gives the first of two
 * adjacent placeholders exactly one character, so a part that starts with a
 * placeholder (`string`, or `${string}px`) can only join text that does not
 * already end with one. Joining the two would add nothing, because the
 * placeholder already covers whatever the part matches.
 */
type Append<Text extends string, Part extends string> = `\0${Part}` extends Part
  ? Text extends unknown
    ? `${Text}\0` extends Text ? Text : `${Text}${Part}`
    : never
  : `${Text}${Part}`

/**
 * The text of a list of parts in full. Literal parts are kept wherever they are
 * known, a later alternation widens to `string`, and a part that is not a string
 * type at all (`TextPart[]` itself) leaves nothing to say.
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
