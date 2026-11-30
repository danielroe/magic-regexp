/**
 * One part of the text an input matches: a string type, or a union of
 * alternatives wrapped in a one-element tuple.
 */
export type TextPart = string | [string]

/**
 * Appends `Part` to each member of `Text`. A member that already ends with a
 * placeholder is left as it is, because a template literal type gives the
 * first of two adjacent placeholders exactly one character.
 */
type Open<Text extends string, Part extends string> = Text extends unknown
  ? [`${Text}\0`] extends [Text] ? Text : `${Text}${Part}`
  : never

/** Joins literal parts, and stops with a placeholder at the first part that is not one literal. */
type Prefix<Parts extends TextPart[], Text extends string>
  = Parts extends [infer Part, ...infer Rest extends TextPart[]]
    ? Part extends string
      ? string extends Part ? Open<Text, string> : Prefix<Rest, `${Text}${Part}`>
      : Part extends [infer Alternatives extends string]
        ? Rest extends [] ? Open<Text, Alternatives> : Open<Open<Text, Alternatives>, string>
        : never
    : Parts extends [] ? Text : string

/**
 * The type of the strings that a list of parts matches. It keeps the text up
 * to the first part that is not one literal, and widens the rest to `string`.
 */
export type TextOf<Parts extends TextPart[]> = Parts extends [string]
  ? Parts[0]
  : Parts extends [[string]]
    ? Parts[0][0]
    : Prefix<Parts, ''>

/** The part for an alternation whose alternatives match `Text`. */
export type Alternatives<Text extends string> = string extends Text ? [string] : [[Text]]
