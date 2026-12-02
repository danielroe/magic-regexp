import { visitRegExpAST } from '@eslint-community/regexpp'
import { alphabet, parsePattern } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'

import { parse } from '../../packages/engine/src'
import { restateModifiers } from '../../packages/engine/test/support/native-bugs'
import * as helpers from '../../src'
import { convert } from '../../src/converter'

const HELPER_NAMES = Object.keys(helpers).filter(key => key !== 'default')

export type RoundTripOutcome
  = | { kind: 'equivalent' }
    | { kind: 'mismatch', message: string }

function evaluate(source: string): RegExp {
  // eslint-disable-next-line no-new-func
  const value = new Function(...HELPER_NAMES, `return ${source}`)(
    ...HELPER_NAMES.map(name => (helpers as Record<string, unknown>)[name]),
  )
  return value
}

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

function alphabetOf(regex: RegExp): string[] {
  const characters = new Set<string>()

  visitRegExpAST(parsePattern(regex.source, regex.flags), {
    onCharacterEnter(node) {
      if (characters.size < 4)
        characters.add(String.fromCodePoint(node.value))
    },
  })

  const pool = alphabet({ flags: regex.flags })
  const sampled = fc.sample(fc.constantFrom(...pool), {
    numRuns: 4,
    seed: hash(`${regex.source}/${regex.flags}`),
  })

  for (const character of ['a', '0', ' ', ...sampled]) {
    if (characters.size >= 8)
      break
    characters.add(character)
  }

  return [...characters]
}

function editsOf(input: string, alphabet: string[]): string[] {
  if (input.length === 0)
    return alphabet.slice(0, 2)

  return [
    input.slice(1),
    input.slice(0, -1),
    input[0] + input,
    input.slice(0, 1) + input.slice(2),
    alphabet[0] + input,
  ]
}

/** Both sides are only compared on short inputs, so a backtracking pattern cannot stall the run. */
const MAX_INPUT_LENGTH = 64
const MAX_INPUTS = 24

/** The characters fast-check's `grapheme-ascii` unit produces. */
const PRINTABLE_ASCII = Array.from({ length: 0x7F - 0x20 }, (_, index) => String.fromCharCode(0x20 + index))

/**
 * `stringMatching` produces a character for a negated class by retrying `grapheme-ascii` until one
 * is outside the class, so it never terminates for a class that matches none of them.
 */
function stallsStringMatching(regex: RegExp): boolean {
  const flags = regex.flags.replace(/[gy]/g, '')
  let stalls = false

  visitRegExpAST(parsePattern(regex.source, regex.flags), {
    onCharacterClassEnter(node) {
      if (!node.negate)
        return

      const single = new RegExp(`^(?:${node.raw})$`, flags)
      if (!PRINTABLE_ASCII.some(character => single.test(character)))
        stalls = true
    },
  })

  return stalls
}

function inputsFor(regex: RegExp): string[] {
  const alphabet = alphabetOf(regex)
  const seed = hash(`${regex.source}/${regex.flags}`)
  const inputs = new Set<string>([''])

  if (!stallsStringMatching(regex)) {
    try {
      const matching = fc.sample(fc.stringMatching(regex), { numRuns: 3, seed })
      for (const sample of matching) {
        inputs.add(sample)
        for (const edit of editsOf(sample, alphabet))
          inputs.add(edit)
      }
    }
    catch {
      // `stringMatching` rejects sticky patterns, `v`-mode patterns, lookbehind and backreferences
    }
  }

  const random = fc.sample(
    fc.array(fc.constantFrom(...alphabet), { maxLength: 4 }).map(characters => characters.join('')),
    { numRuns: 6, seed },
  )
  for (const sample of random)
    inputs.add(sample)

  inputs.add(alphabet.join(''))
  return [...inputs]
    .filter(input => input.length <= MAX_INPUT_LENGTH)
    .slice(0, MAX_INPUTS)
}

export function snapshot(regex: RegExp, input: string): string {
  regex.lastIndex = 0
  const match = regex.exec(input)
  if (match === null)
    return 'null'

  return JSON.stringify({
    index: match.index,
    values: [...match],
    groups: match.groups
      ? { ...match.groups }
      : null,
    indices: match.indices
      ? {
          list: [...match.indices],
          groups: match.indices.groups
            ? { ...match.indices.groups }
            : null,
        }
      : null,
  })
}

/**
 * V8 before 15.4 leaks the `i` of a modifier group onto atoms outside it, so a pattern using
 * modifiers and an equivalent one without them can match differently. Restating gives every atom its
 * own effective `i`, which that V8 evaluates correctly, so two patterns are only held to agree here
 * when their restated forms do.
 *
 * TODO: delete once CI runs a Node with V8 15.4, which keeps the flags on each node (V8 4cc98031138,
 * https://crrev.com/c/8260876).
 */
function restatementsAgree(regex: RegExp, rebuilt: RegExp, input: string): boolean {
  if (!usesModifiers(regex) && !usesModifiers(rebuilt))
    return false

  const restatedRegex = restate(regex)
  const restatedRebuilt = restate(rebuilt)
  return restatedRegex !== undefined
    && restatedRebuilt !== undefined
    && snapshot(restatedRegex, input) === snapshot(restatedRebuilt, input)
}

function usesModifiers(regex: RegExp): boolean {
  return parse(regex.source, regex.flags).nodes.some(node => node.type === 'Modifiers')
}

function restate(regex: RegExp): RegExp | undefined {
  try {
    return new RegExp(restateModifiers(parse(regex.source, regex.flags)), regex.flags)
  }
  catch {
    return undefined
  }
}

/**
 * Compares `regex` with `rebuilt` on the inputs generated for `regex`. A disagreement is excused
 * only when either pattern uses a modifier group and their restated forms agree.
 */
export function compareRoundTrip(regex: RegExp, rebuilt: RegExp, label = rebuilt.source): RoundTripOutcome {
  for (const input of inputsFor(regex)) {
    const expected = snapshot(regex, input)
    const actual = snapshot(rebuilt, input)
    if (expected === actual || restatementsAgree(regex, rebuilt, input))
      continue

    return {
      kind: 'mismatch',
      message: `on ${JSON.stringify(input)} expected ${expected} but \`${label}\` gives ${actual}`,
    }
  }

  return { kind: 'equivalent' }
}

export function checkRoundTrip(source: string, flags = ''): RoundTripOutcome {
  const regex = new RegExp(source, flags)

  let code: string
  try {
    code = convert(regex)
  }
  catch (error) {
    return { kind: 'mismatch', message: `convert threw ${String(error)}` }
  }

  let rebuilt: RegExp
  try {
    rebuilt = evaluate(code)
  }
  catch (error) {
    return { kind: 'mismatch', message: `evaluating \`${code}\` threw ${String(error)}` }
  }

  if (!(rebuilt instanceof RegExp))
    return { kind: 'mismatch', message: `\`${code}\` evaluated to ${typeof rebuilt}` }

  if (rebuilt.flags !== regex.flags)
    return { kind: 'mismatch', message: `\`${code}\` has flags ${rebuilt.flags}, expected ${regex.flags}` }

  return compareRoundTrip(regex, rebuilt, code)
}
