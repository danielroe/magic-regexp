import { describe, expect, it } from 'vitest'
import { anyOf, createRegExp } from '../src'

describe('grouped line terminators', () => {
  for (const separator of [
    ' ',
    '\n',
    '\r',
    '\r\n',
    '\u2028',
    '\u2029',
  ]) {
    it(`captures literals containing ${JSON.stringify(separator)}`, () => {
      const text = `alpha${separator}beta`
      const expression = createRegExp(anyOf(text, 'other').grouped())
      expect(text.match(expression)?.[1]).toBe(text)
      expect('other'.match(expression)?.[1]).toBe('other')
    })
  }

  it('names a multi-line source without a wrapper group', () => {
    const expression = createRegExp(anyOf('alpha\nbeta', 'other').groupedAs('text'))
    expect(expression.toString()).toBe('/(?<text>alpha\\nbeta|other)/')
    expect('alpha\nbeta'.match(expression)?.groups?.text).toBe('alpha\nbeta')
  })
})
