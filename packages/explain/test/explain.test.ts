import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Explanation, Step, StepText } from '../src'

import { parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { explain } from '../src'
import { checkExplanation } from './invariants'

interface Case {
  name: string
  source: string
  flags?: string
  /** Each step on its own line, indented by depth. A reference to the pattern is in braces. */
  steps: string[]
  flagsLine?: string
}

const cases: Case[] = [
  {
    name: 'one character',
    source: 'a',
    steps: [
      'the character a',
    ],
  },
  {
    name: 'a run of literal characters',
    source: 'abc',
    steps: [
      'the text "abc"',
    ],
  },
  {
    name: 'escaped literals in a run',
    source: 'a\\.b',
    steps: [
      'the text "a.b"',
    ],
  },
  {
    name: 'a space',
    source: ' ',
    steps: [
      'a space',
    ],
  },
  {
    name: 'a tab',
    source: '\\t',
    steps: [
      'a tab',
    ],
  },
  {
    name: 'a line feed',
    source: '\\n',
    steps: [
      'a line feed',
    ],
  },
  {
    name: 'a carriage return',
    source: '\\r',
    steps: [
      'a carriage return',
    ],
  },
  {
    name: 'an unnamed control character',
    source: '\\u0001',
    steps: [
      'the character U+0001',
    ],
  },
  {
    name: 'an unnamed C1 control character',
    source: '\\u0080',
    steps: [
      'the character U+0080',
    ],
  },
  {
    name: 'a space that is not the ordinary one',
    source: 'a\\u2002b',
    steps: [
      'the character a',
      'an en space',
      'the character b',
    ],
  },
  {
    name: 'an unnamed separator',
    source: '\\u2008',
    steps: [
      'the character U+2008',
    ],
  },
  {
    name: 'a non-breaking space',
    source: '\\u00A0',
    steps: [
      'a non-breaking space',
    ],
  },
  {
    name: 'a character outside the basic plane',
    source: '\\u{1F600}',
    flags: 'u',
    steps: [
      'the character 😀',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'any character',
    source: '.',
    steps: [
      'any character except a line break',
    ],
  },
  {
    name: 'any character with s',
    source: '.',
    flags: 's',
    steps: [
      'any character, including line breaks',
    ],
    flagsLine: 'letting . match line breaks',
  },
  {
    name: 'a digit',
    source: '\\d',
    steps: [
      'a digit',
    ],
  },
  {
    name: 'not a digit',
    source: '\\D',
    steps: [
      'anything but a digit',
    ],
  },
  {
    name: 'a word character',
    source: '\\w',
    steps: [
      'a word character',
    ],
  },
  {
    name: 'not a word character',
    source: '\\W',
    steps: [
      'anything but a word character',
    ],
  },
  {
    name: 'a whitespace character',
    source: '\\s',
    steps: [
      'a whitespace character',
    ],
  },
  {
    name: 'not a whitespace character',
    source: '\\S',
    steps: [
      'anything but a whitespace character',
    ],
  },
  {
    name: 'a single range',
    source: '[a-z]',
    steps: [
      'a character from a to z',
    ],
  },
  {
    name: 'several members',
    source: '[a-z0-9_]',
    steps: [
      'one of these',
      '  a character from a to z',
      '  a character from 0 to 9',
      '  the character _',
    ],
  },
  {
    name: 'a negated class',
    source: '[^a]',
    steps: [
      'anything but one of these',
      '  the character a',
    ],
  },
  {
    name: 'an empty class',
    source: '[]',
    steps: [
      'no character can match this',
    ],
  },
  {
    name: 'a negated empty class',
    source: '[^]',
    steps: [
      'any character, including line breaks',
    ],
  },
  {
    name: 'a class holding an escape',
    source: '[\\w.-]',
    steps: [
      'one of these',
      '  a word character',
      '  the character .',
      '  the character -',
    ],
  },
  {
    name: 'a class holding a named character',
    source: '[\\t ]',
    steps: [
      'one of these',
      '  a tab',
      '  a space',
    ],
  },
  {
    name: 'a class whose range starts at a control character',
    source: '[\\x00-\\x1F]',
    steps: [
      'a character from a null character to the character U+001F',
    ],
  },
  {
    name: 'a nested class',
    source: '[[a-z]--[aeiou]]',
    flags: 'v',
    steps: [
      'a match in the first of these but not the second',
      '  a character from a to z',
      '  one of these',
      '    the character a',
      '    the character e',
      '    the character i',
      '    the character o',
      '    the character u',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'an intersection',
    source: '[[a-z]&&[^aeiou]]',
    flags: 'v',
    steps: [
      'a match in both of these',
      '  a character from a to z',
      '  anything but one of these',
      '    the character a',
      '    the character e',
      '    the character i',
      '    the character o',
      '    the character u',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'an intersection of strings',
    source: '[\\q{ab|cd}&&\\q{ab}]',
    flags: 'v',
    steps: [
      'a match in both of these',
      '  one of these strings',
      '    the text "ab"',
      '    the text "cd"',
      '  one of these strings',
      '    the text "ab"',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'a subtraction',
    source: '[\\w--\\d]',
    flags: 'v',
    steps: [
      'a match in the first of these but not the second',
      '  a word character',
      '  a digit',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'a chained subtraction',
    source: '[[a-z]--a--e]',
    flags: 'v',
    steps: [
      'a match in the first of these but not the second',
      '  a match in the first of these but not the second',
      '    a character from a to z',
      '    the character a',
      '  the character e',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'a negated intersection',
    source: '[^[a-z]&&[^aeiou]]',
    flags: 'v',
    steps: [
      'anything but a match in both of these',
      '  a character from a to z',
      '  anything but one of these',
      '    the character a',
      '    the character e',
      '    the character i',
      '    the character o',
      '    the character u',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'a string disjunction',
    source: '[\\q{a|bc}]',
    flags: 'v',
    steps: [
      'one of these strings',
      '  the character a',
      '  the text "bc"',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'an empty string alternative',
    source: '[\\q{a|}]',
    flags: 'v',
    steps: [
      'one of these strings',
      '  the character a',
      '  nothing',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'a letter property',
    source: '\\p{L}',
    flags: 'u',
    steps: [
      'a letter',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a negated uppercase property',
    source: '\\P{Lu}',
    flags: 'u',
    steps: [
      'anything but an uppercase letter',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a script property',
    source: '\\p{Script=Greek}',
    flags: 'u',
    steps: [
      'a Greek character',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a script with a vowel to start',
    source: '\\p{Script=Arabic}',
    flags: 'u',
    steps: [
      'an Arabic character',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a general category with its short key',
    source: '\\p{gc=Lu}',
    flags: 'u',
    steps: [
      'an uppercase letter',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a script with its short key',
    source: '\\p{sc=Greek}',
    flags: 'u',
    steps: [
      'a Greek character',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a script extension with its short key',
    source: '\\p{scx=Thai}',
    flags: 'u',
    steps: [
      'a Thai character',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a binary property',
    source: '\\p{ASCII}',
    flags: 'u',
    steps: [
      'an ASCII character',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a property with no plain name',
    source: '\\p{IDS_Binary_Operator}',
    flags: 'u',
    steps: [
      'a character in the Unicode property IDS_Binary_Operator',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a binary property with no plain name',
    source: '\\p{Deprecated}',
    flags: 'u',
    steps: [
      'a character in the Unicode property Deprecated',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a script extension',
    source: '\\p{Script_Extensions=Greek}',
    flags: 'u',
    steps: [
      'a Greek character',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a script with a two word name',
    source: '\\p{Script=Canadian_Aboriginal}',
    flags: 'u',
    steps: [
      'a character in the Unicode property Script=Canadian_Aboriginal',
    ],
    flagsLine: 'treating the pattern as Unicode text',
  },
  {
    name: 'a property of strings',
    source: '\\p{RGI_Emoji}',
    flags: 'v',
    steps: [
      'an emoji sequence',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'a property of joined emoji',
    source: '\\p{RGI_Emoji_ZWJ_Sequence}',
    flags: 'v',
    steps: [
      'an emoji sequence joined with zero-width joiners',
    ],
    flagsLine: 'treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'the ends of the text',
    source: '^a$',
    steps: [
      'at the start of the text',
      'the character a',
      'at the end of the text',
    ],
  },
  {
    name: 'the ends of a line',
    source: '^a$',
    flags: 'm',
    steps: [
      'at the start of a line',
      'the character a',
      'at the end of a line',
    ],
    flagsLine: 'letting ^ and $ match at line breaks',
  },
  {
    name: 'word boundaries',
    source: '\\bfoo\\B',
    steps: [
      'at a word boundary',
      'the text "foo"',
      'not at a word boundary',
    ],
  },
  {
    name: 'a lookahead',
    source: '(?=a)',
    steps: [
      'followed by',
      '  the character a',
    ],
  },
  {
    name: 'a negative lookahead',
    source: '(?!a)',
    steps: [
      'not followed by',
      '  the character a',
    ],
  },
  {
    name: 'a lookbehind',
    source: '(?<=a)',
    steps: [
      'preceded by',
      '  the character a',
    ],
  },
  {
    name: 'a negative lookbehind',
    source: '(?<!a)',
    steps: [
      'not preceded by',
      '  the character a',
    ],
  },
  {
    name: 'a lookahead with alternatives',
    source: '(?=a|b)',
    steps: [
      'followed by one of these',
      '  the character a',
      '  the character b',
    ],
  },
  {
    name: 'an unnamed capture',
    source: '(a)',
    steps: [
      'captured as group 1',
      '  the character a',
    ],
  },
  {
    name: 'a named capture',
    source: '(?<name>a)',
    steps: [
      'captured as "name"',
      '  the character a',
    ],
  },
  {
    name: 'a capture with alternatives',
    source: '(?<letter>a|b)',
    steps: [
      'captured as "letter", one of these',
      '  the character a',
      '  the character b',
    ],
  },
  {
    name: 'a non-capturing group',
    source: '(?:ab)',
    steps: [
      'the text "ab"',
    ],
  },
  {
    name: 'a quantified group',
    source: '(?:ab)+',
    steps: [
      '{the text "ab"}, one or more times',
    ],
  },
  {
    name: 'a group that changes case',
    source: '(?i:ab)',
    steps: [
      'ignoring case',
      '  the text "ab", ignoring case',
    ],
  },
  {
    name: 'a run with no cased letter ignoring case',
    source: '12',
    flags: 'i',
    steps: [
      'the text "12"',
    ],
    flagsLine: 'ignoring case',
  },
  {
    name: 'a range ignoring case',
    source: '[a-z]',
    flags: 'i',
    steps: [
      'a character from a to z, ignoring case',
    ],
    flagsLine: 'ignoring case',
  },
  {
    name: 'a range of digits ignoring case',
    source: '[0-9]',
    flags: 'i',
    steps: [
      'a character from 0 to 9',
    ],
    flagsLine: 'ignoring case',
  },
  {
    name: 'a range with letters inside its ends',
    source: '[!-~]',
    flags: 'i',
    steps: [
      'a character from ! to ~, ignoring case',
    ],
    flagsLine: 'ignoring case',
  },
  {
    name: 'a wide range with scripts inside it',
    source: '[\\u{100}-\\u{3000}]',
    flags: 'iu',
    steps: [
      'a character from Ā to an ideographic space, ignoring case',
    ],
    flagsLine: 'ignoring case, treating the pattern as Unicode text',
  },
  {
    name: 'a wide range whose first character has another case',
    source: '[\\u{A641}-\\u{B641}]',
    flags: 'iu',
    steps: [
      'a character from ꙁ to 뙁, ignoring case',
    ],
    flagsLine: 'ignoring case, treating the pattern as Unicode text',
  },
  {
    name: 'a wide range with no case',
    source: '[\\u{4E00}-\\u{9FFF}]',
    flags: 'iu',
    steps: [
      'a character from 一 to 鿿',
    ],
    flagsLine: 'ignoring case, treating the pattern as Unicode text',
  },
  {
    name: 'a string disjunction ignoring case',
    source: '[\\q{ab|12}]',
    flags: 'iv',
    steps: [
      'one of these strings',
      '  the text "ab", ignoring case',
      '  the text "12"',
    ],
    flagsLine: 'ignoring case, treating the pattern as Unicode text, with set operations in character classes',
  },
  {
    name: 'a group that changes several modifiers',
    source: '(?i-ms:ab)',
    steps: [
      'ignoring case and letting ^ and $ match only at the ends of the text and letting . stop at line breaks',
      '  the text "ab", ignoring case',
    ],
  },
  {
    name: 'a group that turns case folding off',
    source: '(?-i:ab)',
    flags: 'i',
    steps: [
      'matching case',
      '  the text "ab"',
    ],
    flagsLine: 'ignoring case',
  },
  {
    name: 'a numbered backreference',
    source: '(a)\\1',
    steps: [
      'captured as group 1',
      '  the character a',
      'the same text as group 1',
    ],
  },
  {
    name: 'a named backreference',
    source: '(?<letter>a)\\k<letter>',
    steps: [
      'captured as "letter"',
      '  the character a',
      'the same text as group "letter"',
    ],
  },
  {
    name: 'a backreference ignoring case',
    source: '(?<letter>a)\\k<letter>',
    flags: 'i',
    steps: [
      'captured as "letter"',
      '  the character a, ignoring case',
      'the same text as group "letter", ignoring case',
    ],
    flagsLine: 'ignoring case',
  },
  {
    name: 'a choice',
    source: 'a|b',
    steps: [
      'one of these',
      '  the character a',
      '  the character b',
    ],
  },
  {
    name: 'choices with several characters',
    source: 'ab|cd',
    steps: [
      'one of these',
      '  the text "ab"',
      '  the text "cd"',
    ],
  },
  {
    name: 'a choice inside a choice',
    source: 'a|b(?:c|d)',
    steps: [
      'one of these',
      '  the character a',
      '  the character b then {one of these}',
      '    the character c',
      '    the character d',
    ],
  },
  {
    name: 'an empty choice',
    source: 'a|',
    steps: [
      'one of these',
      '  the character a',
      '  nothing',
    ],
  },
  {
    name: 'only choices',
    source: '|',
    steps: [
      'one of these',
      '  nothing',
      '  nothing',
    ],
  },
  {
    name: 'an empty group',
    source: '(?:)',
    steps: [
      'nothing',
    ],
  },
  {
    name: 'an empty pattern',
    source: '',
    steps: [
      'an empty pattern',
    ],
  },
  {
    name: 'any number of times',
    source: '\\d*',
    steps: [
      '{a digit}, any number of times',
    ],
  },
  {
    name: 'one or more times',
    source: '\\d+',
    steps: [
      '{a digit}, one or more times',
    ],
  },
  {
    name: 'optionally',
    source: '\\d?',
    steps: [
      '{a digit}, optionally',
    ],
  },
  {
    name: 'exactly four times',
    source: '\\d{4}',
    steps: [
      '{a digit}, exactly 4 times',
    ],
  },
  {
    name: 'exactly once',
    source: '\\d{1}',
    steps: [
      '{a digit}, exactly once',
    ],
  },
  {
    name: 'no times',
    source: '\\d{0}',
    steps: [
      '{a digit}, never',
    ],
  },
  {
    name: 'between two and five times',
    source: '\\d{2,5}',
    steps: [
      '{a digit}, between 2 and 5 times',
    ],
  },
  {
    name: 'two or more times',
    source: '\\d{2,}',
    steps: [
      '{a digit}, 2 or more times',
    ],
  },
  {
    name: 'up to three times',
    source: '\\d{0,3}',
    steps: [
      '{a digit}, up to 3 times',
    ],
  },
  {
    name: 'lazily one or more times',
    source: '\\d+?',
    steps: [
      '{a digit}, one or more times, as few as possible',
    ],
  },
  {
    name: 'lazily any number of times',
    source: '\\d*?',
    steps: [
      '{a digit}, any number of times, as few as possible',
    ],
  },
  {
    name: 'lazily optionally',
    source: '\\d??',
    steps: [
      '{a digit}, optionally, as few as possible',
    ],
  },
  {
    name: 'lazily between two and five times',
    source: '\\d{2,5}?',
    steps: [
      '{a digit}, between 2 and 5 times, as few as possible',
    ],
  },
  {
    name: 'a quantified literal',
    source: 'ab?',
    steps: [
      'the character a',
      '{the character b}, optionally',
    ],
  },
  {
    name: 'a quantified class',
    source: '[a-z]+',
    steps: [
      '{a character from a to z}, one or more times',
    ],
  },
  {
    name: 'a quantified capture',
    source: '(?<pair>ab){2}',
    steps: [
      '{captured as "pair"}, exactly 2 times',
      '  the text "ab"',
    ],
  },
  {
    name: 'a literal between quantified literals',
    source: 'a+b+c',
    steps: [
      '{the character a}, one or more times',
      '{the character b}, one or more times',
      'the character c',
    ],
  },
  {
    name: 'a lazy group',
    source: '(?:a|b){2,}?',
    steps: [
      '{one of these}, 2 or more times, as few as possible',
      '  the character a',
      '  the character b',
    ],
  },
  {
    name: 'a duplicated named capture',
    source: '(?<a>x)|(?<a>y)',
    steps: [
      'one of these',
      '  captured as "a"',
      '    the character x',
      '  captured as "a"',
      '    the character y',
    ],
  },
]

const flagCases: { name: string, flags: string, flagsLine: string }[] = [
  { name: 'd', flags: 'd', flagsLine: 'also reports where each match starts and ends' },
  { name: 'g', flags: 'g', flagsLine: 'finds every match in the text' },
  { name: 'i', flags: 'i', flagsLine: 'ignoring case' },
  { name: 'm', flags: 'm', flagsLine: 'letting ^ and $ match at line breaks' },
  { name: 's', flags: 's', flagsLine: 'letting . match line breaks' },
  { name: 'u', flags: 'u', flagsLine: 'treating the pattern as Unicode text' },
  { name: 'v', flags: 'v', flagsLine: 'treating the pattern as Unicode text, with set operations in character classes' },
  { name: 'y', flags: 'y', flagsLine: 'only matching at the position where the search starts' },
  { name: 'dgi', flags: 'dgi', flagsLine: 'also reports where each match starts and ends, finds every match in the text, ignoring case' },
  { name: 'gimsuy', flags: 'gimsuy', flagsLine: 'finds every match in the text, ignoring case, letting ^ and $ match at line breaks, letting . match line breaks, treating the pattern as Unicode text, only matching at the position where the search starts' },
]

function segmentText(text: readonly StepText[]): string {
  return text.map(segment => typeof segment === 'string'
    ? segment
    : `{${segment.text}}`).join('')
}

function outline(steps: readonly Step[], depth = 0): string[] {
  return steps.flatMap(step => [
    `${'  '.repeat(depth)}${segmentText(step.text)}`,
    ...outline(step.children, depth + 1),
  ])
}

function explanationOf(source: string, flags = ''): { parsed: ParsedRegExp, explanation: Explanation } {
  const parsed = parse(source, flags)
  return {
    parsed,
    explanation: explain(parsed),
  }
}

describe('explain', () => {
  it.each(cases)('$name', ({ source, flags, steps, flagsLine }) => {
    const { explanation } = explanationOf(source, flags)
    expect(outline(explanation.steps)).toEqual(steps)
    expect(explanation.flags).toBe(flagsLine ?? null)
  })

  it.each(cases)('keeps its invariants for $name', ({ source, flags }) => {
    const { parsed, explanation } = explanationOf(source, flags)
    checkExplanation(parsed, explanation)
  })

  it('returns the same explanation twice', () => {
    for (const { source, flags } of cases)
      expect(explain(parse(source, flags))).toEqual(explain(parse(source, flags)))
  })

  it.each(flagCases)('names the $name flag', ({ flags, flagsLine }) => {
    expect(explanationOf('a', flags).explanation.flags).toBe(flagsLine)
  })

  it('names no flags when the pattern has none', () => {
    expect(explanationOf('a').explanation.flags).toBeNull()
  })

  it('carries the first character of a merged run and a range over the whole run', () => {
    expect(explanationOf('abc').explanation.steps).toEqual([
      {
        node: 2,
        start: 0,
        end: 3,
        text: ['the text "abc"'],
        children: [],
      },
    ])
  })

  it('links a word in a step to the part of the pattern it stands for', () => {
    expect(explanationOf('a+').explanation.steps).toEqual([
      {
        node: 2,
        start: 0,
        end: 2,
        text: [
          {
            node: 3,
            start: 0,
            end: 1,
            text: 'the character a',
          },
          ', one or more times',
        ],
        children: [],
      },
    ])
  })
})
