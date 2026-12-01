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

/** Joins parts until the text ends with a placeholder, which already matches whatever follows. */
type Prefix<Parts extends TextPart[], Text extends string>
  = Text extends unknown
    ? `${Text}\0` extends Text
      ? Text
      : Parts extends [infer Part, ...infer Rest extends TextPart[]]
        ? Part extends string
          ? Prefix<Rest, `${Text}${Part}`>
          : Part extends [infer Alternatives extends string]
            ? Rest extends [] ? Open<Text, Alternatives> : Open<Open<Text, Alternatives>, string>
            : never
        : Parts extends [] ? Text : string
    : never

interface Next { 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 7, 7: 8 }

type Skipped = [unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown]

/** `Prefix` for a tuple of known length. It reads the first eight parts by index, which leaves the tuple as it is. */
type Walk<Parts extends TextPart[], Text extends string, I extends number>
  = Text extends unknown
    ? `${Text}\0` extends Text
      ? Text
      : Parts['length'] extends I
        ? Text
        : I extends keyof Next
          ? Parts[I] extends infer Part
            ? Part extends string
              ? Walk<Parts, `${Text}${Part}`, Next[I]>
              : Part extends [infer Alternatives extends string]
                ? Parts['length'] extends Next[I] ? Open<Text, Alternatives> : Open<Open<Text, Alternatives>, string>
                : never
            : never
          : Parts extends [...Skipped, ...infer Rest extends TextPart[]] ? Prefix<Rest, Text> : never
    : never

/**
 * The type of the strings that a list of parts matches. It keeps the text up
 * to the first part that is not one literal, and widens the rest to `string`.
 */
export type TextOf<Parts extends TextPart[]> = Parts extends [string]
  ? Parts[0]
  : Parts extends [[string]]
    ? Parts[0][0]
    : Parts extends [unknown, unknown, unknown, unknown, ...unknown[]]
      ? Parts['length'] extends infer Length
        ? number extends Length ? Prefix<Parts, ''> : Walk<Parts, '', 0>
        : never
      : Prefix<Parts, ''>

/** The part for an alternation whose alternatives match `Text`. */
export type Alternatives<Text extends string> = string extends Text ? [string] : [[Text]]
