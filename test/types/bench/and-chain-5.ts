import { createRegExp, digit, exactly, letter } from 'magic-regexp'

export const chain = exactly('start')
  .and('-')
  .and(digit)
  .and('.')
  .and(letter)
  .and('foo')

export const regExp = createRegExp(chain)

declare const input: string

export const matched = input.match(regExp)?.[0]
