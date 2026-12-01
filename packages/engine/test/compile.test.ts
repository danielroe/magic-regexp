import { describe, expect, it } from 'vitest'
import { compile, features, parse, supportedFeatures, UnsupportedError } from '../src'

describe('compile', () => {
  it('only claims features that exist', () => {
    expect([...supportedFeatures].filter(feature => !features.includes(feature))).toEqual([])
  })

  it('names the features of a pattern that it does not support', (context) => {
    const parsed = parse(String.raw`^(?i:[\q{ab}--a].)(?<n>b)*?\k<n>(?<=\p{L})|\b`, 'dgv')
    const unsupported = [...parsed.features].filter(feature => !supportedFeatures.has(feature)).sort()
    if (!unsupported.length)
      return context.skip()
    expect(() => compile(parsed)).toThrow(UnsupportedError)
    expect(() => compile(parsed)).toThrow(unsupported.join(', '))
  })

  it('compiles to a program that refers back to the parsed pattern', () => {
    const parsed = parse('a|b')
    expect(compile(parsed).parsed).toBe(parsed)
  })
})
