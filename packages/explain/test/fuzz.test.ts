import { parse } from '@magic-regexp/engine'
import { FEATURES, regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { explain } from '../src'
import { checkExplanation } from './invariants'

const RUNS = Number(process.env.TOOLING_FUZZ_RUNS) || 400

/** Patterns that may use everything ES2025 allows, under every flag. */
const patterns = regexpArbitrary({
  flags: 'dgimsyuv',
  features: new Set(FEATURES),
})

describe('any pattern', () => {
  it('explains without throwing and keeps every invariant', () => {
    fc.assert(fc.property(patterns, (pattern) => {
      const parsed = parse(pattern.source, pattern.flags)
      const explanation = explain(parsed)
      checkExplanation(parsed, explanation)
      expect(explain(parse(pattern.source, pattern.flags))).toEqual(explanation)
    }), { numRuns: RUNS })
  })
})
