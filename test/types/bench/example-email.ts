import { anyOf, createRegExp, digit, letter, oneOrMore } from 'magic-regexp'

export const email = createRegExp(
  oneOrMore(anyOf(letter, digit, '-', '.', '_', '+')).groupedAs('localPart'),
  '@',
  oneOrMore(anyOf(letter, digit, '-', '.')).groupedAs('domain'),
  '.',
  oneOrMore(letter).groupedAs('tld'),
)

declare const input: string

export const match = input.match(email)
export const domain = match?.groups.domain
export const tld = match?.groups.tld
export const valid = email.test(input)
export const exec = email.exec(input)?.groups?.localPart
