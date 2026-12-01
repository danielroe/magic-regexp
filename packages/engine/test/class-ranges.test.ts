import { describe, expect, it } from 'vitest'
import { compile, exec, parse } from '../src'

describe('a range under the `i` flag', () => {
  it('keeps a bound that is `^`, which negates a class when it comes first', () => {
    const program = compile(parse('[^^-_]', 'i'))
    expect(exec(program, 'A').status).toBe('match')
    expect(exec(program, '^').status).toBe('no-match')
  })

  it('accepts the folded characters between its bounds', () => {
    const program = compile(parse('[A-_]', 'i'))
    expect(exec(program, 'a').status).toBe('match')
    expect(exec(program, 'Z').status).toBe('match')
  })
})
