import { describe, expect, it } from 'vitest'
import * as helpers from '../src'
import { convert } from '../src/converter'

const helperNames = Object.keys(helpers).filter(key => key !== 'default')

function evaluate(source: string): RegExp {
  // eslint-disable-next-line no-new-func
  return new Function(...helperNames, `return ${source}`)(
    ...helperNames.map(name => (helpers as Record<string, unknown>)[name]),
  )
}

const inputs = [
  '',
  '"',
  '*',
  '0',
  '2',
  '3',
  '4',
  '7',
  '8',
  '9',
  'I',
  ';',
  '\b',
  '\u00FF',
  '\u0179',
]

describe('legacy numeric escapes', () => {
  it.each(['\\42', '\\8', '\\073', '\\377'])('/%s/ converts to a pattern that matches the same strings', (source) => {
    const regex = new RegExp(source)
    const converted = evaluate(convert(regex))

    for (const input of inputs) {
      expect(converted.test(input), `${converted} disagrees on ${JSON.stringify(input)}`)
        .toBe(regex.test(input))
    }
  })
})
