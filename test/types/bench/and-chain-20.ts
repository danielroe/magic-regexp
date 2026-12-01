import { char, createRegExp, digit, exactly, letter, whitespace, wordChar } from 'magic-regexp'

export const chain = exactly('start')
  .and('-')
  .and(digit)
  .and('.')
  .and(letter)
  .and('foo')
  .and(whitespace)
  .and('a/b')
  .and(wordChar)
  .and('?')
  .and(char)
  .and('-')
  .and(digit)
  .and('.')
  .and(letter)
  .and('foo')
  .and(whitespace)
  .and('a/b')
  .and(wordChar)
  .and('?')
  .and(char)

export const regExp = createRegExp(chain)

declare const input: string

export const matched = input.match(regExp)?.[0]
