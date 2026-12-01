import { createRegExp, digit, exactly } from 'magic-regexp'

export const nested = exactly('core')
  .and('b')
  .groupedAs('g1')
  .and(digit)
  .grouped()
  .and('d')
  .groupedAs('g3')
  .and(digit)
  .grouped()
  .and('f')
  .groupedAs('g5')

export const regExp = createRegExp(nested)

declare const input: string

export const match = input.match(regExp)
export const outer = match?.[1]
export const inner = match?.[5]
export const named = match?.groups.g1
