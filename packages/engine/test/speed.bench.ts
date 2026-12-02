/* eslint-disable test/consistent-test-it */
import { describe, test } from 'vitest'
import { compile, createCoverage, exec, parse } from '../src'

/** The three reference patterns each run to this many steps, so a bench measures one fixed amount of work. */
const STEPS = 1_000_000

const references = [
  {
    name: 'catastrophic alternation',
    source: '(?:a|a)*b',
    input: 'a'.repeat(24),
  },
  {
    name: 'long quantifier',
    source: '(?:[a-z][a-z])+$',
    input: 'a'.repeat(700_000),
  },
  {
    name: 'lookarounds and captures',
    source: '^(?:(?=a)(a)|b)*c',
    input: 'ab'.repeat(200_000),
  },
]

describe('one million steps', () => {
  const programs = references.map(({ name, source, input }) => ({
    name,
    program: compile(parse(source)),
    input,
  }))

  test('without a consumer', async ({ bench }) => {
    await bench.compare(...programs.map(({ name, program, input }) => bench(name, () => {
      exec(program, input, { maxSteps: STEPS })
    })), { iterations: 5, warmupIterations: 1 })
  })

  test('with coverage', async ({ bench }) => {
    const coverages = programs.map(({ name, program }) => ({
      name,
      coverage: createCoverage(program),
    }))
    await bench.compare(...coverages.map(({ name, coverage }, index) => bench(name, () => {
      coverage.exec(programs[index]!.input, { maxSteps: STEPS })
    })), { iterations: 5, warmupIterations: 1 })
  })
})
