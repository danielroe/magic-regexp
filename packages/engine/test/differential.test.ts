import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compile, parse, supportedFeatures } from '../src'
import { cases, commonInputs } from './fixtures/cases'
import { compileSupported, expectAgreement, nativeAccepts, parserAccepts } from './support/differential'
import { candidateArbitrary, generatable, inputArbitrary, patternArbitrary } from './support/patterns'

describe('edge cases agree with native RegExp', () => {
  for (const { source, flags, inputs } of cases) {
    for (const flag of flags) {
      it(`/${source}/${flag}`, (context) => {
        expect(nativeAccepts(source, flag)).toBe(true)
        const program = compileSupported(source, flag)
        if (!program)
          return context.skip()
        for (const input of inputs.concat(commonInputs)) {
          const last = /[gy]/.test(flag)
            ? input.length + 1
            : 0
          for (let lastIndex = 0; lastIndex <= last; lastIndex++)
            expect(expectAgreement(program, input, lastIndex), 'finishes within the step limit').toBe(true)
        }
      })
    }
  }
})

describe('lastIndex values that are not indices agree with native RegExp', () => {
  it.each([0.5, 1.9, -1, Number.NaN, Infinity])('%s', (lastIndex) => {
    for (const flags of ['', 'g', 'y']) {
      const program = compile(parse('a', flags))
      for (const input of ['ab', 'ba', 'b'])
        expect(expectAgreement(program, input, lastIndex)).toBe(true)
    }
  })
})

describe('random patterns agree with native RegExp', () => {
  const numRuns = Number(process.env.ENGINE_FUZZ_RUNS) || 2000
  const timeout = 10_000 + numRuns

  it('the generator covers every supported feature', () => {
    expect([...supportedFeatures].filter(feature => !generatable.has(feature))).toEqual([])
  })

  it.each([1, 2, 3])('seed %i', { timeout }, (seed) => {
    let aborted = 0
    fc.assert(fc.property(patternArbitrary(supportedFeatures), inputArbitrary(), fc.nat(11), ({ source, flags }, input, lastIndex) => {
      if (!expectAgreement(compile(parse(source, flags)), input, lastIndex))
        aborted++
    }), { seed, numRuns })
    expect(aborted).toBeLessThanOrEqual(numRuns / 100)
  })

  it('the parser accepts exactly what native RegExp accepts', { timeout }, () => {
    fc.assert(fc.property(candidateArbitrary(generatable), ({ source, flags }) => {
      expect(parserAccepts(source, flags)).toBe(nativeAccepts(source, flags))
    }), { seed: 1, numRuns })
  })
})
