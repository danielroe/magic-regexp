import { createRegExp, exactly, global, maybe, oneOrMore, whitespace, wordChar } from 'magic-regexp'

const key = oneOrMore(wordChar).groupedAs('key')
const value = oneOrMore(wordChar).groupedAs('value')
const pattern = exactly(key, maybe(whitespace), '=', maybe(whitespace), value)

export const pair = createRegExp(pattern)
export const pairs = createRegExp(pattern, [global])

declare const input: string

export const match0 = input.match(pair)?.groups.key
export const all1 = [
  ...input.matchAll(pairs),
].map(match => match.groups.value)
export const replaced2 = input.replace(pair, (_, key, value) => `${value}=${key}`)
export const replacedAll3 = input.replaceAll(pairs, (_, key, value) => `${value}=${key}`)
export const exec4 = pair.exec(input)?.[2]
