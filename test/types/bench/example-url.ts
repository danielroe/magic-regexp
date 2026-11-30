import { anyOf, createRegExp, digit, exactly, global, letter, maybe, oneOrMore } from 'magic-regexp'

const schema = exactly(letter)
  .and(oneOrMore(anyOf(letter, digit, '+', '-', '.')))
  .groupedAs('schema')

const userinfo = oneOrMore(
  anyOf(letter, digit, '-', '.', '_', '~', '!', '$', '&', '"', '*', '+', ',', ';', '=', ':', '%'),
).groupedAs('userinfo')
const host = oneOrMore(anyOf(letter, digit, '-', '.')).groupedAs('host')
const port = oneOrMore(digit).groupedAs('port')
const authority = maybe(userinfo, '@').and(host, maybe(':', port)).groupedAs('authority')

const path = oneOrMore(
  anyOf(
    letter,
    digit,
    '-',
    '.',
    '_',
    '~',
    '!',
    '$',
    '&',
    '\'',
    '(',
    ')',
    '*',
    '+',
    ',',
    ';',
    '=',
    ':',
    '@',
    '%',
    '/',
  ),
).groupedAs('path')

const query = oneOrMore(
  anyOf(
    letter,
    digit,
    '-',
    '.',
    '_',
    '~',
    '!',
    '$',
    '&',
    '\'',
    '(',
    ')',
    '*',
    '+',
    ',',
    ';',
    '=',
    ':',
    '@',
    '%',
    '/',
    '?',
  ),
).groupedAs('query')

const fragment = oneOrMore(
  anyOf(
    letter,
    digit,
    '-',
    '.',
    '_',
    '~',
    '!',
    '$',
    '&',
    '\'',
    '(',
    ')',
    '*',
    '+',
    ',',
    ';',
    '=',
    ':',
    '@',
    '%',
    '/',
    '?',
  ),
).groupedAs('fragment')

const pattern = schema.and('://').and(authority).and(maybe(path), maybe('?', query), maybe('#', fragment))

export const url = createRegExp(pattern)
export const urls = createRegExp(pattern, [global])

declare const input: string

export const match = input.match(url)
export const origin = match && `${match.groups.schema}://${match.groups.host}`
export const portNumber = Number(match?.groups.port)
export const location = match && [match.groups.path, match.groups.query, match.groups.fragment]
export const exec = url.exec(input)?.groups?.authority
export const hosts = [
  ...input.matchAll(urls),
].map(found => found.groups.host)
export const redacted = input.replace(urls, (_, schema) => `${schema}://redacted`)
