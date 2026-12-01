import { anyOf, createRegExp, digit, exactly, letter, maybe, oneOrMore } from 'magic-regexp'

export const regExp = createRegExp(
  oneOrMore(digit).groupedAs('g1'),
  oneOrMore(letter).groupedAs('g2'),
  anyOf('a', 'b', 'c').groupedAs('g3'),
  exactly('x').and(digit).groupedAs('g4'),
  maybe('y').groupedAs('g5'),
)

declare const input: string

export const match = input.match(regExp)
export const first = match?.groups.g1
export const middle = match?.groups.g3
export const last = match?.groups.g5
export const indexed = match?.[5]
export const replaced = input.replace(regExp, (...args) => args[1])
