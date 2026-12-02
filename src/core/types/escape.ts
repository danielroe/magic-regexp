export type Escape<
  T extends string,
  EscapeChar extends string,
> = T extends `${infer Start}${EscapeChar}${string}`
  ? Start extends `${string}${EscapeChar}${string}`
    ? never
    : T extends `${Start}${infer Char}${infer Rest}`
      ? Char extends EscapeChar
        ? `${Start}\\${Char}${Escape<Rest, EscapeChar>}`
        : never
      : never
  : T

/**
 * A punctuator that `v` mode reserves when it appears twice in a row, and the escape that breaks
 * the pair. A hex escape is valid in a class under both `u` and `v`; a backslash on the punctuator
 * itself is not valid under `u`.
 */
interface PunctuatorEscape {
  '&': '\\x26'
  '!': '\\x21'
  '#': '\\x23'
  '$': '\\x24'
  '%': '\\x25'
  '*': '\\x2a'
  '+': '\\x2b'
  ',': '\\x2c'
  '.': '\\x2e'
  ':': '\\x3a'
  ';': '\\x3b'
  '<': '\\x3c'
  '=': '\\x3d'
  '>': '\\x3e'
  '?': '\\x3f'
  '@': '\\x40'
  '~': '\\x7e'
  '`': '\\x60'
}

type Punctuator = keyof PunctuatorEscape

/** The characters that need a backslash inside a character class or a `\q{...}` string under both `u` and `v`. */
type ClassEscapeChar = '\\' | '^' | '-' | ']' | '(' | ')' | '[' | '{' | '}' | '/' | '|'

type Special = ClassEscapeChar | Punctuator

type NeedsEscape = `${string}${Special}${string}`

type EscapedChar<Char extends string, Previous extends string>
  = Char extends ClassEscapeChar ? `\\${Char}`
    : Char extends Punctuator ? (Char extends Previous ? PunctuatorEscape[Char] : Char)
      : Char

/** The punctuator that the next character may not repeat, or nothing once one has been escaped. */
type NextPrevious<Char extends string, Previous extends string>
  = Char extends ClassEscapeChar ? ''
    : Char extends Punctuator ? (Char extends Previous ? '' : Char)
      : ''

/**
 * Escapes one character at a time. `Previous` starts as every punctuator, so that an escaped string
 * never starts with one and can follow another member of the same class. Past a placeholder, the
 * escaping depends on characters the type does not know, so the rest is `string`.
 */
type EscapeEachChar<T extends string, Previous extends string = Punctuator, Escaped extends string = ''>
  = T extends `${infer Head}${infer Rest}`
    ? `${bigint}` extends Head
      ? `${Escaped}${string}`
      : `${number}` extends Head
        ? `${Escaped}${string}`
        : EscapeEachChar<Rest, NextPrevious<Head, Previous>, `${Escaped}${EscapedChar<Head, Previous>}`>
    : `${Escaped}${T}`

/** A string escaped for a character class or a `\q{...}` string. */
export type EscapeChar<T extends string> = T extends unknown ? [T] extends [NeedsEscape] ? EscapeEachChar<T> : T : never

export type StripEscapes<T extends string> = T extends `${infer A}\\${infer B}` ? `${A}${B}` : T

/** The characters that need a backslash outside a character class, as keys. */
interface ExactEscapes { '.': 0, '*': 0, '+': 0, '?': 0, '^': 0, '$': 0, '{': 0, '}': 0, '(': 0, ')': 0, '|': 0, '[': 0, ']': 0, '\\': 0, '/': 0 }

export type ExactEscapeChar = keyof ExactEscapes

/** `${string}${ExactEscapeChar}${string}`, spelled out so that no template is distributed over the union. */
type Unescaped
  = | `${string}.${string}`
    | `${string}*${string}`
    | `${string}+${string}`
    | `${string}?${string}`
    | `${string}^${string}`
    | `${string}$${string}`
    | `${string}{${string}`
    | `${string}}${string}`
    | `${string}(${string}`
    | `${string})${string}`
    | `${string}|${string}`
    | `${string}[${string}`
    | `${string}]${string}`
    | `${string}\\${string}`
    | `${string}/${string}`

export type EscapeExact<T extends string> = T extends unknown
  ? [T] extends [Unescaped] ? Escape<T, ExactEscapeChar> : T
  : never
