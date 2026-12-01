import { describe, expect, it } from 'vitest'
import { compile, parse } from '../src'
import { expectAgreement } from './support/differential'

const patterns = [
  String.raw`(?<=\p{RGI_Emoji})x`,
  String.raw`(?<=[\p{RGI_Emoji}a])x`,
  String.raw`(?<=[\p{RGI_Emoji}--\q{\u{1F1E6}\u{1F1E7}}])x`,
  String.raw`(?<=[\p{Basic_Emoji}--\q{\u{1F44D}}])x`,
  String.raw`(?<=[\q{\u{1F600}}])x`,
  String.raw`(?<=[\q{ab|a}])x`,
  String.raw`(?<=[\q{ab|a}b])x`,
]

const prefix = 'a'.repeat(5000)

const inputs = [
  '',
  'x',
  '\u{1F600}x',
  '\u{1F44D}\u{1F3FD}x',
  '\u{1F1E6}\u{1F1E7}x',
  'abx',
  'ax',
  'bx',
  `${prefix}x`,
  `${prefix}\u{1F44D}x`,
  `${prefix}\u{1F1E6}\u{1F1E7}x`,
  `${prefix}abx`,
  `${prefix}ax`,
]

describe('classes that match strings inside a lookbehind', () => {
  for (const source of patterns) {
    it(`/${source}/v agrees with native RegExp`, () => {
      const program = compile(parse(source, 'v'))
      for (const input of inputs)
        expect(expectAgreement(program, input, 0), 'finishes within the step limit').toBe(true)
    })
  }
})
