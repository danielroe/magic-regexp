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
export const match5 = input.match(pair)?.groups.key
export const all6 = [
  ...input.matchAll(pairs),
].map(match => match.groups.value)
export const replaced7 = input.replace(pair, (_, key, value) => `${value}=${key}`)
export const replacedAll8 = input.replaceAll(pairs, (_, key, value) => `${value}=${key}`)
export const exec9 = pair.exec(input)?.[2]
export const match10 = input.match(pair)?.groups.key
export const all11 = [
  ...input.matchAll(pairs),
].map(match => match.groups.value)
export const replaced12 = input.replace(pair, (_, key, value) => `${value}=${key}`)
export const replacedAll13 = input.replaceAll(pairs, (_, key, value) => `${value}=${key}`)
export const exec14 = pair.exec(input)?.[2]
export const match15 = input.match(pair)?.groups.key
export const all16 = [
  ...input.matchAll(pairs),
].map(match => match.groups.value)
export const replaced17 = input.replace(pair, (_, key, value) => `${value}=${key}`)
export const replacedAll18 = input.replaceAll(pairs, (_, key, value) => `${value}=${key}`)
export const exec19 = pair.exec(input)?.[2]
export const match20 = input.match(pair)?.groups.key
export const all21 = [
  ...input.matchAll(pairs),
].map(match => match.groups.value)
export const replaced22 = input.replace(pair, (_, key, value) => `${value}=${key}`)
export const replacedAll23 = input.replaceAll(pairs, (_, key, value) => `${value}=${key}`)
export const exec24 = pair.exec(input)?.[2]
export const match25 = input.match(pair)?.groups.key
export const all26 = [
  ...input.matchAll(pairs),
].map(match => match.groups.value)
export const replaced27 = input.replace(pair, (_, key, value) => `${value}=${key}`)
export const replacedAll28 = input.replaceAll(pairs, (_, key, value) => `${value}=${key}`)
export const exec29 = pair.exec(input)?.[2]
export const match30 = input.match(pair)?.groups.key
export const all31 = [
  ...input.matchAll(pairs),
].map(match => match.groups.value)
export const replaced32 = input.replace(pair, (_, key, value) => `${value}=${key}`)
export const replacedAll33 = input.replaceAll(pairs, (_, key, value) => `${value}=${key}`)
export const exec34 = pair.exec(input)?.[2]
export const match35 = input.match(pair)?.groups.key
export const all36 = [
  ...input.matchAll(pairs),
].map(match => match.groups.value)
export const replaced37 = input.replace(pair, (_, key, value) => `${value}=${key}`)
export const replacedAll38 = input.replaceAll(pairs, (_, key, value) => `${value}=${key}`)
export const exec39 = pair.exec(input)?.[2]
