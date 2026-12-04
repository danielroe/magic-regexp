import fc from 'fast-check'
import { exactly } from 'magic-regexp'
import { expect, it } from 'vitest'
import { toStandardSchema } from '../src/index'

const metacharacters = [...'\\^$.|?*+()[]{}']

const literalText = fc.oneof(
  fc.string(),
  fc.string({ unit: 'grapheme' }),
  fc.string({
    unit: fc.constantFrom(...metacharacters),
  }),
)

it('accepts exactly the strings that are equal to the literal text', () => {
  fc.assert(fc.property(literalText, (text) => {
    const schema = toStandardSchema(exactly(text))
    expect(schema['~standard'].validate(text)).toEqual({ value: text })
    expect(schema['~standard'].validate(`${text}x`)).toHaveProperty('issues')
    expect(schema['~standard'].validate(`x${text}`)).toHaveProperty('issues')
  }))
})
