import type { Flag, InferString, Input } from 'magic-regexp'
import type { StandardSchemaV1 } from './standard-schema'

import { createRegExp, exactly, raw } from 'magic-regexp'

export type { StandardSchemaV1 } from './standard-schema'

/** The flag a `\p{...}`, `\P{...}` or `\q{...}` sequence needs, once it is followed by a brace. */
const ESCAPE_FLAG: Record<string, Flag | undefined> = { p: 'u', P: 'u', q: 'v' }

/**
 * The flags the pattern needs: `v` for set syntax (`\q{...}`, an operator between classes, or a
 * balanced class inside a class), `u` for a Unicode property, and none otherwise. Escapes are skipped
 * and classes counted, so text that only looks like set notation (`a--b`, `[\[]`, `[&&]`) adds
 * nothing, and a class left unclosed, which `v` cannot read, keeps the pattern legacy.
 */
function neededFlags(source: string): Flag[] {
  let sets = false
  let classes = 0
  let nested = false
  let property = false
  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (char === '\\') {
      if (source[index + 2] === '{') {
        const flag = ESCAPE_FLAG[source[index + 1]]
        sets ||= flag === 'v'
        property ||= flag === 'u'
      }
      index++
    }
    else if (char === '[') {
      nested ||= classes > 0
      classes++
    }
    else if (char === ']') {
      classes = Math.max(0, classes - 1)
    }
    else if (classes > 0 && (char === '-' || char === '&') && source[index + 1] === char && source[index - 1] === ']') {
      // An operator between two classes inside a class is the only form `magic-regexp` emits for a set expression.
      sets = true
    }
  }
  if (sets || (nested && classes === 0)) {
    return ['v']
  }
  if (property) {
    return ['u']
  }
  return []
}

/**
 * Anchors the pattern. The bare pattern is built first, because the wrapper turns a source such as
 * `)|(?:` into one that compiles and matches every string.
 */
function anchor(input: Input, flags: Flag[]): RegExp {
  createRegExp(input, flags)
  return createRegExp(raw('^(?:'), input, raw(')$'), flags)
}

function anchoredRegExp(input: Input): RegExp {
  const flags = neededFlags(exactly(input).toString())
  try {
    return anchor(input, flags)
  }
  catch (error) {
    if (flags[0] !== 'u') {
      throw error
    }
    // A property of strings is valid only under `v`, and the source does not say which properties those are.
    return anchor(input, ['v'])
  }
}

/**
 * Builds a Standard Schema validator from a magic-regexp input. The pattern is anchored, so a
 * string is valid when the input matches the whole of it, and the validated value is typed as
 * the text the input matches.
 *
 * @example
 * const slug = toStandardSchema(exactly(oneOrMore(letter), '-', oneOrMore(letter)))
 * slug['~standard'].validate('hello-world') // { value: 'hello-world' }
 */
export function toStandardSchema<Source extends Input>(input: Source): StandardSchemaV1<string, InferString<Source>> {
  const regExp = anchoredRegExp(input)
  return {
    '~standard': {
      version: 1,
      vendor: 'magic-regexp',
      validate: (value) => {
        if (typeof value !== 'string') {
          return {
            issues: [
              { message: 'Expected a string' },
            ],
          }
        }
        if (!regExp.test(value)) {
          return {
            issues: [
              { message: `Expected a string matching ${regExp}` },
            ],
          }
        }
        return { value: value as InferString<Source> }
      },
    },
  }
}
