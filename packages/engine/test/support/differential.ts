import type { ParsedRegExp, Program } from '../../src'
import type { Outcome } from './outcome'

import { expect } from 'vitest'
import { compile, parse, supportedFeatures, UnsupportedError } from '../../src'
import { nativeBug } from './native-bugs'
import { engineOutcome, nativeOutcome } from './outcome'

/**
 * Compiles the pattern, or returns `undefined` when it uses a feature outside `supportedFeatures`.
 * A pattern that only uses supported features has to compile.
 */
export function compileSupported(source: string, flags: string): Program | undefined {
  const parsed = parse(source, flags)
  if ([...parsed.features].every(feature => supportedFeatures.has(feature)))
    return compile(parsed)
  expect(() => compile(parsed)).toThrow(UnsupportedError)
}

/**
 * Fails unless the interpreter and native RegExp agree on everything observable about one exec call.
 * Returns `false` when the interpreter ran out of steps instead.
 */
export function expectAgreement(program: Program, input: string, lastIndex: number, maxSteps?: number): boolean {
  const outcome = engineOutcome(program, input, lastIndex, maxSteps)
  if (outcome === 'aborted')
    return false
  expectNativeOutcome(program.parsed, input, lastIndex, outcome)
  return true
}

/** Fails unless native RegExp returns `outcome` for the exec call, or returns something else because of a known native bug. */
export function expectNativeOutcome(parsed: ParsedRegExp, input: string, lastIndex: number, outcome: Outcome): void {
  const { source, flags } = parsed
  try {
    expect(outcome, `/${source}/${flags.raw} on ${JSON.stringify(input)} at ${lastIndex}`).toEqual(nativeOutcome(source, flags.raw, input, lastIndex))
  }
  catch (error) {
    if (!nativeBug(parsed, input, lastIndex, outcome))
      throw error
  }
}

export function nativeAccepts(source: string, flags: string): boolean {
  try {
    // eslint-disable-next-line no-new
    new RegExp(source, flags)
    return true
  }
  catch {
    return false
  }
}

export function parserAccepts(source: string, flags: string): boolean {
  try {
    parse(source, flags)
    return true
  }
  catch {
    return false
  }
}
