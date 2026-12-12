import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { CharSet } from '../src/charset'

import type { Measurement } from '../src/probe'
import { compile, parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { attackSuffixes, attackText, prefixFor } from '../src/attack'
import { findCandidates, findRetriesCandidates } from '../src/candidates'
import { anyChar, charSetOf, complement, fold, intersect, isEmpty, noChar, sampleChar, subtract, union } from '../src/charset'
import { createFacts } from '../src/facts'
import { analyse } from '../src/index'
import { attemptSteps, classifyGrowth, positionSteps, searchSteps } from '../src/probe'
import { buildReason } from '../src/reason'

const nothing: ReadonlySet<number> = new Set()
const digit: CharSet = [
  [0x30, 0x39],
]
const word: CharSet = [
  [0x30, 0x39],
  [0x41, 0x5A],
  [0x5F, 0x5F],
  [0x61, 0x7A],
]

function range(lo: number, hi = lo): CharSet {
  return [
    [lo, hi],
  ]
}

function find(parsed: ParsedRegExp, match: (candidate: AST.Node) => boolean): AST.Node {
  const found = parsed.nodes.find(node => match(node))
  if (!found)
    throw new Error('node not found')
  return found
}

function first(parsed: ParsedRegExp, type: AST.Node['type']): AST.Node {
  return find(parsed, node => node.type === type)
}

describe('charset', () => {
  it('combines ranges', () => {
    expect(union(noChar, range(97))).toEqual(range(97))
    expect(union(range(97), noChar)).toEqual(range(97))
    expect(union(range(97), range(98, 100))).toEqual(range(97, 100))
    expect(union(range(97), range(99))).toEqual([
      [97, 97],
      [99, 99],
    ])
    expect(intersect(range(97, 100), range(99, 105))).toEqual(range(99, 100))
    expect(intersect(range(97), range(99))).toEqual([])
    expect(subtract(range(97, 100), range(98))).toEqual([
      [97, 97],
      [99, 100],
    ])
    expect(subtract(range(97, 100), range(0, 200))).toEqual([])
    expect(subtract([
      [97, 100],
      [110, 120],
    ], range(90, 105))).toEqual(range(110, 120))
    expect(complement(anyChar)).toEqual([])
    expect(complement(range(97))).toEqual([
      [0, 96],
      [98, 0x10FFFF],
    ])
    expect(isEmpty(noChar)).toBe(true)
    expect(isEmpty(range(97))).toBe(false)
  })

  it('folds case', () => {
    expect(fold(range(97, 99))).toEqual([
      [65, 67],
      [97, 99],
    ])
    expect(fold(range(65, 67))).toEqual([
      [65, 67],
      [97, 99],
    ])
    expect(fold(range(0x17F))).toEqual([
      [0x73, 0x73],
      [0x17F, 0x17F],
    ])
    expect(fold(range(0x212A))).toEqual([
      [0x6B, 0x6B],
      [0x212A, 0x212A],
    ])
    expect(fold(range(0xDF))).toEqual([
      [0xDF, 0xDF],
      [0x1E9E, 0x1E9E],
    ])
    expect(fold(range(0x1E9E))).toEqual([
      [0xDF, 0xDF],
      [0x1E9E, 0x1E9E],
    ])
    expect(fold(range(0x100))).toEqual(range(0x100))
  })

  it('samples one character', () => {
    expect(sampleChar(range(97))).toBe(97)
    expect(sampleChar(range(0x20, 0x21), new Set([0x20]))).toBe(0x21)
    expect(sampleChar(range(97), new Set([97]))).toBe(97)
    expect(sampleChar(range(0x01))).toBe(0x01)
    expect(sampleChar(range(0x2603))).toBe(0x2603)
    expect(sampleChar(range(0xD800))).toBeNull()
    expect(sampleChar(range(0xD800, 0xE000))).toBe(0xE000)
    expect(sampleChar(range(0))).toBe(0)
    expect(sampleChar(noChar)).toBeNull()
  })

  it('samples an unavoided member wherever the set holds one', () => {
    expect(sampleChar(range(0, 1), new Set([0]))).toBe(1)
    const lowSurrogateNeighbours = new Set(Array.from({ length: 0x800 }, (_, index) => 0xD000 + index))
    expect(sampleChar(range(0xD000, 0xE100), lowSurrogateNeighbours)).toBe(0xE000)
    expect(sampleChar(range(0x1F600), new Set([0x1F600]))).toBe(0x1F600)
  })

  it('reads the set of an atom', () => {
    const cases: [string, string, CharSet][] = [
      [
        '.',
        '',
        subtract(anyChar, [
          [10, 10],
          [13, 13],
          [0x2028, 0x2029],
        ]),
      ],
      ['.', 's', anyChar],
      ['\\d', '', digit],
      [
        '\\D',
        '',
        complement(digit),
      ],
      ['\\w', '', word],
      [
        '\\W',
        '',
        complement(word),
      ],
      ['\\p{L}', 'u', anyChar],
      ['\\P{L}', 'u', anyChar],
      [
        '[^a]',
        '',
        complement(range(97)),
      ],
      [
        '[^a]',
        'i',
        complement(fold(range(97))),
      ],
      [
        '[a-z]',
        'i',
        fold(range(97, 122)),
      ],
      [
        '[\\w--\\d]',
        'v',
        subtract(word, digit),
      ],
      [
        '[\\q{ab}]',
        'v',
        range(97, 98),
      ],
      ['[a&&b]', 'v', []],
      [
        '[^\\w&&\\d]',
        'v',
        complement(intersect(word, digit)),
      ],
    ]
    for (const [source, flags, expected] of cases) {
      const parsed = parse(source, flags)
      expect(charSetOf(parsed.nodes[2]!, parsed)).toEqual(expected)
    }
  })

  it('leaves in what an approximate set cannot rule out', () => {
    const cases: [string, string, CharSet][] = [
      [
        '[a--\\p{Nd}]',
        'v',
        range(97),
      ],
      ['[^\\p{L}]', 'u', anyChar],
      ['[^\\p{L}--a]', 'v', anyChar],
      [
        '[^\\w--\\d]',
        'v',
        complement(subtract(word, digit)),
      ],
      [
        '[[a-c]--[b&&\\p{L}]]',
        'v',
        range(97, 99),
      ],
    ]
    for (const [source, flags, expected] of cases) {
      const parsed = parse(source, flags)
      expect(charSetOf(parsed.nodes[2]!, parsed)).toEqual(expected)
    }
  })

  it('reads a space set', () => {
    const parsed = parse('\\s')
    expect(sampleChar(charSetOf(parsed.nodes[2]!, parsed))).toBe(0x20)
  })

  it('has no set for a node that matches no single character', () => {
    const parsed = parse('(a)')
    expect(charSetOf(parsed.pattern, parsed)).toEqual(noChar)
    expect(charSetOf(parsed.nodes[1]!, parsed)).toEqual(noChar)
  })
})

describe('facts', () => {
  it('describes groups, quantifiers and alternatives', () => {
    const parsed = parse('(?:ab|c)+')
    const facts = createFacts(parsed)
    const group = first(parsed, 'Group')
    expect(facts.of(group)).toEqual({
      nullable: false,
      minLength: 1,
      maxLength: 2,
      first: [
        [97, 97],
        [99, 99],
      ],
    })
    expect(facts.of(parsed.pattern)).toEqual({
      nullable: false,
      minLength: 1,
      maxLength: Number.POSITIVE_INFINITY,
      first: [
        [97, 97],
        [99, 99],
      ],
    })
    expect(facts.shortest(group, nothing)).toEqual([99])
    expect(facts.shortest(parsed.pattern, nothing)).toEqual([99])
    const ties = parse('(?:ab|cd|e?|f)')
    expect(createFacts(ties).shortest(ties.pattern, nothing)).toEqual([])
    const firstOfEqual = parse('(?:ab|cd)')
    expect(createFacts(firstOfEqual).shortest(firstOfEqual.pattern, nothing)).toEqual([97, 98])
    expect(facts.consumed(parsed.pattern)).toEqual(range(97, 99))
  })

  it('gives a repeat that cannot run no width and no first character', () => {
    const parsed = parse('(?:a*){0}')
    expect(createFacts(parsed).of(parsed.nodes[2]!)).toEqual({
      nullable: true,
      minLength: 0,
      maxLength: 0,
      first: noChar,
    })
  })

  it('gives a repeat of a zero-width body no width', () => {
    const parsed = parse('(?:)*(?:a){2,}')
    const facts = createFacts(parsed)
    const quantifiers = parsed.nodes.filter(node => node.type === 'Quantifier')
    expect(facts.of(quantifiers[0]!).maxLength).toBe(0)
    expect(facts.of(quantifiers[1]!).maxLength).toBe(Number.POSITIVE_INFINITY)
  })

  it('treats a backreference as the group it names', () => {
    const numbered = parse('(a+)\\1')
    const numberedFacts = createFacts(numbered)
    const reference = first(numbered, 'Backreference')
    expect(numberedFacts.of(reference)).toEqual({
      nullable: true,
      minLength: 0,
      maxLength: Number.POSITIVE_INFINITY,
      first: range(97),
    })
    expect(numberedFacts.shortest(reference, nothing)).toEqual([97])

    const named = parse('(?<a>x+)\\k<a>')
    expect(createFacts(named).shortest(first(named, 'Backreference'), nothing)).toEqual([120])
  })

  it('treats a reference to a group it sits in as empty', () => {
    const parsed = parse('(a\\1)+b')
    const reference = first(parsed, 'Backreference')
    const facts = createFacts(parsed)
    expect(facts.of(reference)).toEqual({
      nullable: true,
      minLength: 0,
      maxLength: Number.POSITIVE_INFINITY,
      first: noChar,
    })
    expect(facts.shortest(reference, nothing)).toEqual([])
    expect(analyse(parsed).unsafe).toBe(true)
  })

  it('samples each capture once however many references repeat it', () => {
    let source = '(a)'
    for (let level = 2; level <= 40; level++)
      source += `(a|\\${level - 1}\\${level - 1})`
    const parsed = parse(`(?:${source})+b`)
    expect(createFacts(parsed).shortest(parsed.nodes[2]!, nothing)).toEqual(Array.from({ length: 40 }).fill(97))
  })

  it('widens a set once it holds more ranges than it is worth keeping', () => {
    let captures = '(a)'
    for (let index = 2; index <= 300; index++)
      captures += `(a\\u{${(0x4E00 + 2 * index).toString(16)}}\\${index - 1})`
    const chained = parse(`(?:${captures})+b`, 'u')
    const facts = createFacts(chained)
    expect(chained.groups.every(group => facts.consumed(group).length <= 64)).toBe(true)
    expect(facts.consumed(chained.groups[299]!)).toEqual(anyChar)
    expect(facts.consumed(chained.groups[10]!)).toHaveLength(11)

    const branches = Array.from({ length: 100 }, (_, index) => `\\u{${(0x4E00 + 2 * index).toString(16)}}`).join('|')
    const alternation = parse(`(?:${branches})`, 'u')
    expect(createFacts(alternation).of(alternation.pattern).first).toEqual(anyChar)
  })

  it('finds a character one of the node\'s own consuming atoms matches', () => {
    const parsed = parse('(?:(?=x)[\\uD800]|b)(c)\\1(\\2)')
    const facts = createFacts(parsed)
    expect(facts.member(parsed.nodes[2]!)).toBe(0x62)
    expect(facts.member(first(parsed, 'Backreference'))).toBe(0x63)
    const unset = parse('(\\1)')
    expect(createFacts(unset).member(unset.pattern)).toBeNull()
  })

  it('looks for a member in each capture once however many references repeat it', () => {
    let source = '([\\uD800])'
    for (let level = 2; level <= 40; level++)
      source += `(\\${level - 1}\\${level - 1})`
    const parsed = parse(`${source}(?:\\40|z)`)
    expect(createFacts(parsed).member(parsed.pattern)).toBe(0x7A)
  })

  it('counts the characters a backreference can match', () => {
    const plain = parse('(a)(\\1)')
    expect(createFacts(plain).consumed(plain.nodes[5]!)).toEqual(range(97))
    const folded = parse('(a)(?i:\\1)')
    expect(createFacts(folded).consumed(first(folded, 'Backreference'))).toEqual(fold(range(97)))
    const unset = parse('(a\\1)')
    expect(createFacts(unset).consumed(first(unset, 'Backreference'))).toEqual(noChar)
  })

  it('has no sample for a reference no group answers', () => {
    const facts = createFacts(parse('(a)'))
    const orphan = { type: 'Backreference', ref: 9 } as unknown as AST.Backreference
    expect(facts.shortest(orphan, nothing)).toEqual([])
    expect(facts.of(orphan)).toEqual({
      nullable: true,
      minLength: 0,
      maxLength: Number.POSITIVE_INFINITY,
      first: noChar,
    })
  })

  it('counts the characters a lookaround can match', () => {
    const parsed = parse('(?=ab)c')
    const facts = createFacts(parsed)
    const lookahead = find(parsed, node => node.type === 'Assertion' && node.kind === 'lookahead')
    const anchored = parse('^a')
    const anchor = find(anchored, node => node.type === 'Assertion' && node.kind === 'start')
    expect(facts.consumed(lookahead)).toEqual(range(97, 98))

    const behind = parse('(?<=ab)c')
    expect(createFacts(behind).consumed(first(behind, 'Assertion'))).toEqual(range(97, 98))
    expect(createFacts(anchored).consumed(anchor)).toEqual(noChar)
    expect(facts.consumed(parsed.nodes[1]!)).toEqual(range(97, 99))
    const repeated = parse('(a)\\1')
    expect(createFacts(repeated).consumed(repeated.nodes[1]!)).toEqual(range(97))
  })

  it('samples a class string', () => {
    const parsed = parse('[\\q{ab}]', 'v')
    expect(createFacts(parsed).shortest(first(parsed, 'ClassStringDisjunction'), nothing)).toEqual([97, 98])
    const unsampleable = parse('[\\q{\\uD800}]', 'v')
    expect(createFacts(unsampleable).shortest(first(unsampleable, 'ClassStringDisjunction'), nothing)).toBeNull()
  })

  it('has nothing for a node it never walks', () => {
    const parsed = parse('(?i:a)')
    const facts = createFacts(parsed)
    const modifiers = first(parsed, 'Modifiers')
    expect(facts.of(modifiers)).toEqual({
      nullable: true,
      minLength: 0,
      maxLength: 0,
      first: noChar,
    })
    expect(facts.shortest(modifiers, nothing)).toEqual([])
    expect(facts.consumed(modifiers)).toEqual(noChar)
  })

  it('has no sample for a class it cannot pick a character from', () => {
    const parsed = parse('[\\uD800]')
    expect(createFacts(parsed).shortest(first(parsed, 'CharacterClass'), nothing)).toBeNull()
  })

  it('samples nothing longer than its limit', () => {
    const parsed = parse('a{65}(?:b{100000}){100000}(?:){1000000000}')
    const facts = createFacts(parsed)
    const quantifiers = parsed.nodes.filter(node => node.type === 'Quantifier')
    expect(facts.shortest(quantifiers[0]!, nothing)).toBeNull()
    expect(facts.shortest(quantifiers[1]!, nothing)).toBeNull()
    expect(facts.shortest(quantifiers[3]!, nothing)).toEqual([])
    expect(createFacts(parsed, 65).shortest(quantifiers[0]!, nothing)).toHaveLength(65)
    expect(facts.shortest(parse('a{40}b{40}').pattern, nothing)).toBeNull()
  })

  it('samples an optional quantifier of an unsampleable element', () => {
    const parsed = parse('[\\uD800]*[\\uD800]+')
    const facts = createFacts(parsed)
    const quantifiers = parsed.nodes.filter(node => node.type === 'Quantifier')
    expect(facts.shortest(quantifiers[0]!, nothing)).toEqual([])
    expect(facts.shortest(quantifiers[1]!, nothing)).toBeNull()
  })
})

describe('candidates', () => {
  it('proposes nested repeats', () => {
    const parsed = parse('(a+)+b')
    const candidates = findCandidates(parsed, createFacts(parsed))
    expect(candidates).toHaveLength(1)
    expect(candidates[0]!.kind).toBe('nested')
  })

  it('proposes overlapping branches', () => {
    const parsed = parse('(?:a|aa)+b')
    expect(findCandidates(parsed, createFacts(parsed))[0]!.kind).toBe('alternation')
  })

  it('tells interleaved branch sets from overlapping ones', () => {
    const interleaved = parse('(?:[ace]|[bdf])+')
    expect(findCandidates(interleaved, createFacts(interleaved))).toEqual([])
    const overlapping = parse('(?:[ace]|x|[e-g])+')
    expect(findCandidates(overlapping, createFacts(overlapping))[0]!.kind).toBe('alternation')
  })

  it('checks a group of many disjoint branches', () => {
    const branches = Array.from({ length: 10_000 }, (_, index) => `\\u{${(0x4E00 + index).toString(16)}}`).join('|')
    const parsed = parse(`(?:${branches})*`, 'u')
    expect(findCandidates(parsed, createFacts(parsed))).toEqual([])
  })

  it('proposes repeats in one sequence', () => {
    const parsed = parse('.*.*=.*')
    expect(findCandidates(parsed, createFacts(parsed))[0]!.kind).toBe('sequence')
  })

  it('pairs repeats with a literal between them that both accept', () => {
    const parsed = parse('[\\w.]+\\.[\\w.]+')
    expect(findCandidates(parsed, createFacts(parsed))).toHaveLength(1)
  })

  it('leaves repeats alone when the part between them matches neither', () => {
    const parsed = parse('[a-z]+@[a-z]+')
    expect(findCandidates(parsed, createFacts(parsed))).toEqual([])
  })

  it('looks past a zero-width assertion between repeats', () => {
    const parsed = parse('a+(?=a)a+b')
    expect(findCandidates(parsed, createFacts(parsed))).toHaveLength(1)
  })

  it('looks past a repeat that shares no characters', () => {
    const parsed = parse('a+b*a+c')
    expect(findCandidates(parsed, createFacts(parsed))).toHaveLength(1)
  })

  it('leaves a repeat alone when what follows it cannot share its characters', () => {
    const parsed = parse('(ab+)+c')
    expect(findCandidates(parsed, createFacts(parsed))).toEqual([])
  })

  it('ignores a repeat that cannot consume anything', () => {
    const parsed = parse('(?=a)*b')
    expect(findCandidates(parsed, createFacts(parsed))).toEqual([])
  })

  it('finds a repeat nested in a repeat, not at the start of a body', () => {
    const parsed = parse('(?:ba+a)+c')
    expect(findCandidates(parsed, createFacts(parsed))).toHaveLength(1)
  })

  it('walks up out of a repeat nested in another repeat', () => {
    const parsed = parse('((a+)+x)+')
    expect(findCandidates(parsed, createFacts(parsed)).map(candidate => candidate.quantifier)).toEqual([
      parsed.nodes[2],
      parsed.nodes[5],
    ])
  })

  it('stops at its limit', () => {
    const parsed = parse('(a+)+b'.repeat(9))
    expect(findCandidates(parsed, createFacts(parsed))).toHaveLength(8)
  })

  it('stops pairing repeats in one long sequence at its limit', () => {
    const lefts = Array.from({ length: 800 }, (_, index) => `\\u{${(0x4E00 + index).toString(16)}}*`).join('')
    const parsed = parse(`${lefts}z${'[\\u4E00-\\u9FFF]*'.repeat(800)}`, 'u')
    const candidates = findCandidates(parsed, createFacts(parsed))
    expect(candidates).toHaveLength(8)
    expect(candidates.every(candidate => candidate.kind === 'sequence')).toBe(true)
  })

  it('proposes the repeats a failing search tries again', () => {
    const parsed = parse('a+b')
    const candidates = findRetriesCandidates(parsed, createFacts(parsed))
    expect(candidates).toHaveLength(1)
    expect(candidates[0]!.kind).toBe('retries')
    expect(candidates[0]!.quantifier).toBe(parsed.nodes[2])
  })

  it('leaves a repeat alone when every attempt starts at the same offset', () => {
    const anchored = parse('^a+b')
    expect(findRetriesCandidates(anchored, createFacts(anchored))).toEqual([])
    const grouped = parse('^(a+)b')
    expect(findRetriesCandidates(grouped, createFacts(grouped))).toEqual([])
    const multiline = parse('^a+b', 'm')
    expect(findRetriesCandidates(multiline, createFacts(multiline))).toHaveLength(1)
    const sticky = parse('a+b', 'y')
    expect(findRetriesCandidates(sticky, createFacts(sticky))).toEqual([])
  })

  it('leaves a repeat inside a lookaround alone', () => {
    const sources = [
      '(?=a+)b',
      '(?<=a+)b',
      '(?!a+)b',
      '(?<!a+)b',
    ]
    for (const source of sources) {
      const parsed = parse(source)
      expect(findRetriesCandidates(parsed, createFacts(parsed))).toEqual([])
    }
  })

  it('leaves a zero-width repeat alone when looking for retries', () => {
    const parsed = parse('(?=a)*b')
    expect(findRetriesCandidates(parsed, createFacts(parsed))).toEqual([])
  })

  it('stops its retries scan at the same limit', () => {
    const parsed = parse('a+b'.repeat(9))
    expect(findRetriesCandidates(parsed, createFacts(parsed))).toHaveLength(8)
  })
})

describe('attack', () => {
  it('offers suffixes that force a failure', () => {
    expect(attackSuffixes).toContain('')
    expect(attackSuffixes).toContain('!')
  })

  it('builds a prefix from the repeats the target sits in', () => {
    const parsed = parse('x(?:y(a+)+)+z')
    const facts = createFacts(parsed)
    const quantifiers = parsed.nodes.filter(node => node.type === 'Quantifier')
    expect(prefixFor(quantifiers[1]!, facts, nothing)).toBe('xy')
  })

  it('repeats an attack', () => {
    const parsed = parse('(a+)+b')
    const quantifier = parsed.nodes[2]!
    expect(attackText({
      prefix: 'x',
      pump: 'a',
      pumpNode: quantifier,
      suffix: '!',
    }, 3)).toBe('xaaa!')
  })

  it('gives up on a prefix it cannot sample', () => {
    const parsed = parse('[\\uD800](a+)+b')
    expect(prefixFor(first(parsed, 'Quantifier'), createFacts(parsed), nothing)).toBeNull()
  })

  it('gives up on a prefix longer than any attack string', () => {
    const parsed = parse(`${'a'.repeat(40)}(a+)+b`)
    expect(prefixFor(first(parsed, 'Quantifier'), createFacts(parsed), nothing)).toBeNull()
  })

  it('repeats the enclosing iteration before the target', () => {
    const parsed = parse('(?:(a+)+){2,}')
    const facts = createFacts(parsed)
    const quantifiers = parsed.nodes.filter(node => node.type === 'Quantifier')
    expect(prefixFor(quantifiers[1]!, facts, nothing)).toBe('a')
  })

  it('samples an enclosing body only when an earlier iteration is required', () => {
    const optional = parse('(?:(a+)+b{100})?c')
    const optionalQuantifiers = optional.nodes.filter(node => node.type === 'Quantifier')
    expect(prefixFor(optionalQuantifiers[1]!, createFacts(optional), nothing)).toBe('')

    const repeated = parse('(?:[\\uD800](a+)+){2}')
    const repeatedQuantifiers = repeated.nodes.filter(node => node.type === 'Quantifier')
    expect(prefixFor(repeatedQuantifiers[1]!, createFacts(repeated), nothing)).toBeNull()
  })

  it('skips enclosing iterations that add nothing to the prefix', () => {
    const parsed = parse('(?:(?:)|(a+)+){1000000000}')
    const quantifiers = parsed.nodes.filter(node => node.type === 'Quantifier')
    expect(prefixFor(quantifiers[1]!, createFacts(parsed), nothing)).toBe('')
  })

  it('gives up when the enclosing iterations are too long', () => {
    const parsed = parse('(?:(a+)+){40}')
    const facts = createFacts(parsed)
    const quantifiers = parsed.nodes.filter(node => node.type === 'Quantifier')
    expect(prefixFor(quantifiers[1]!, facts, nothing)).toBeNull()
  })
})

describe('probe', () => {
  it('counts the first attempt and the whole search', () => {
    const program = compile(parse('a+b'))
    const attempt = attemptSteps(program, 'aaac', 1000)
    expect(attempt.aborted).toBe(false)
    expect(attempt.steps).toBeGreaterThan(0)
    expect(attemptSteps(program, 'aaac', 2)).toEqual({ steps: 3, aborted: true })

    const search = searchSteps(program, 'aaac', 1000)
    expect(search.aborted).toBe(false)
    expect(search.steps).toBeGreaterThan(attempt.steps)
    expect(searchSteps(program, 'aaac', 2)).toEqual({ steps: 3, aborted: true })

    const positions = positionSteps(program, 'aaac', 1000)
    expect(positions.stepsByPosition.reduce((sum, count) => sum + count, 0)).toBe(positions.steps)
    expect(positions.stepsByPosition).toHaveLength(5)
  })

  it('reads exponential growth', () => {
    const steps: Record<number, number> = {
      2: 4,
      4: 16,
      8: 256,
      16: 65536,
      32: 2 ** 32,
    }
    expect(classifyGrowth(repeats => ({ steps: steps[repeats] ?? 0, aborted: false }), 200_000)).toEqual({ growth: 'exponential' })
  })

  it('reads polynomial growth', () => {
    const steps: Record<number, number> = {
      2: 8,
      4: 64,
      8: 512,
      16: 4096,
      32: 32768,
    }
    expect(classifyGrowth(repeats => ({ steps: steps[repeats] ?? 0, aborted: false }), 200_000)).toEqual({ growth: 'polynomial', degree: 3 })
  })

  it('reads no growth', () => {
    expect(classifyGrowth(() => ({ steps: 10, aborted: false }), 200_000)).toBeNull()
  })

  it('reads nothing from a probe that runs out of budget at its smallest count', () => {
    expect(classifyGrowth(() => ({ steps: 200_001, aborted: true }), 200_000)).toBeNull()
    const stopsAfterBaseline = (repeats: number): Measurement => ({
      steps: repeats > 0
        ? 201
        : 1,
      aborted: repeats > 0,
    })
    expect(classifyGrowth(stopsAfterBaseline, 200)).toBeNull()
    expect(classifyGrowth(repeats => ({ steps: repeats ** 4, aborted: repeats > 2 }), 200)).toBeNull()
  })

  it('reads a probe that runs out of budget after one comparison', () => {
    const steps: Record<number, number> = { 2: 10, 4: 100 }
    expect(classifyGrowth(repeats => ({ steps: steps[repeats] ?? 0, aborted: repeats === 8 }), 200_000)).toEqual({ growth: 'exponential' })
  })

  it('reads an explosion that only shows at a high pump count', () => {
    const steps: Record<number, number> = { 2: 4, 4: 8, 8: 16 }
    expect(classifyGrowth(repeats => ({ steps: steps[repeats] ?? 0, aborted: repeats === 16 }), 200_000)).toEqual({ growth: 'exponential' })
  })

  it('ignores a budget that only bounds its own ratio', () => {
    const steps: Record<number, number> = { 2: 4, 4: 1024, 8: 190_000 }
    expect(classifyGrowth(repeats => ({ steps: steps[repeats] ?? 0, aborted: repeats === 16 }), 200_000)).toEqual({ growth: 'polynomial', degree: 8 })
  })

  it('reads a growth steeper than it can name', () => {
    const steps: Record<number, number> = {
      2: 512,
      4: 262144,
      8: 134217728,
      16: 68719476736,
      32: 2 ** 45,
    }
    expect(classifyGrowth(repeats => ({ steps: steps[repeats] ?? 0, aborted: false }), 200_000)).toEqual({ growth: 'polynomial', degree: 8 })
  })

  it('takes the cost without a pump off every count', () => {
    expect(classifyGrowth(repeats => ({ steps: 4096 + repeats ** 3, aborted: false }), 200_000)).toEqual({ growth: 'polynomial', degree: 3 })
    expect(classifyGrowth(repeats => ({ steps: 4096 + 2 ** repeats, aborted: repeats > 16 }), 200_000)).toEqual({ growth: 'exponential' })
    expect(classifyGrowth(repeats => ({ steps: 200_001, aborted: repeats === 0 }), 200_000)).toBeNull()
  })
})

describe('reason', () => {
  const base = {
    trigger: '.*.*',
    pump: '.',
    follow: null,
    kind: 'sequence',
    cause: 'backtracking',
  } as const

  it('names a square, a cube and a higher power', () => {
    expect(buildReason({
      ...base,
      growth: { growth: 'polynomial', degree: 2 },
    })).toContain('square')
    expect(buildReason({
      ...base,
      growth: { growth: 'polynomial', degree: 3 },
    })).toContain('cube')
    expect(buildReason({
      ...base,
      growth: { growth: 'polynomial', degree: 4 },
    })).toContain('4th power')
  })

  it('describes a repeat that every attempt scans again', () => {
    const retries = {
      ...base,
      cause: 'retries',
      kind: 'retries',
      follow: 'b',
    } as const
    expect(buildReason({
      ...retries,
      growth: { growth: 'polynomial', degree: 2 },
    })).toBe('`.*.*` is tried again from every later position, so a run of `.` with no `b` after it takes about four times as long each time it doubles.')
    expect(buildReason({
      ...retries,
      growth: { growth: 'polynomial', degree: 3 },
    })).toContain('about eight times')
    expect(buildReason({
      ...retries,
      growth: { growth: 'polynomial', degree: 4 },
    })).toContain('about 16 times')
    expect(buildReason({
      ...retries,
      growth: { growth: 'exponential' },
    })).toContain('roughly doubles')
    expect(buildReason({
      ...retries,
      cause: 'backtracking',
      growth: { growth: 'polynomial', degree: 3 },
    })).toBe('`.*.*` is tried again from every later position, and one attempt at a run of `.` with no `b` after it already grows faster than the run, so the whole call takes about eight times as long each time it doubles.')
  })

  it('names no part of the source when a part holds a backtick', () => {
    expect(buildReason({
      ...base,
      kind: 'nested',
      trigger: '(`+)+',
      pump: '`+',
      growth: { growth: 'exponential' },
    })).toBe('This part of the pattern repeats a repeat, so the work for a run of the characters it repeats with nothing the rest of the pattern accepts after it roughly doubles the work with each extra character.')
  })

  it('describes each kind of repeat', () => {
    expect(buildReason({
      ...base,
      growth: { growth: 'exponential' },
    })).toContain('roughly doubles')
    expect(buildReason({
      ...base,
      kind: 'nested',
      growth: { growth: 'exponential' },
    })).toContain('repeats a repeat')
    expect(buildReason({
      ...base,
      kind: 'alternation',
      growth: { growth: 'exponential' },
    })).toContain('branches')
    expect(buildReason({
      ...base,
      follow: 'b',
      growth: { growth: 'exponential' },
    })).toContain('with no `b` after it')
  })
})

describe('analyse internals', () => {
  it('needs nothing from a pattern without a candidate', () => {
    expect(analyse(parse('abc'))).toEqual({ unsafe: false })
  })

  it('skips a pump it cannot sample', () => {
    expect(analyse(parse('(?:[\\uD800]+[\\uD800a]+)+x'))).toEqual({ unsafe: false })
  })

  it('has no pump from a body that matches nothing', () => {
    expect(analyse(parse('(a*)+b')).unsafe).toBe(true)
  })

  it('attacks a pattern whose prefix is the pump character', () => {
    const report = analyse(parse('a(a+)+b'))
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.short.text).toBe('aaaaa')
  })

  it('reports the repeat that is slow, not the first one the scan proposed', () => {
    const nested = analyse(parse('(?:ab|ac)+d|(x+)+y'))
    if (!nested.unsafe)
      throw new Error('expected an unsafe report')
    expect(nested.cause).toBe('backtracking')
    expect(nested.short.text).toBe('xxxx')

    const sequence = analyse(parse('a+(?:ab)+a+c'))
    if (!sequence.unsafe)
      throw new Error('expected an unsafe report')
    expect(sequence.reason).toContain('`a+` is tried again')
  })

  it('moves past a candidate the interpreter rejects', () => {
    const report = analyse(parse('(?:a+)|(b+)+c'))
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.short.text).toBe('bbbb')
  })

  it('gives up when the prefix is too long to attack', () => {
    expect(analyse(parse(`${'a'.repeat(40)}(a+)+b`))).toEqual({ unsafe: false })
    expect(analyse(parse(`${'a'.repeat(20)}(a+)+b`))).toEqual({ unsafe: false })
  })

  it('pumps a character the class holds when its set is widened', () => {
    const members = Array.from({ length: 65 }, (_, index) => `\\u{${(0x4E00 + 2 * index).toString(16)}}`).join('')
    const report = analyse(parse(`^(?:[${members}]*)+b`, 'u'))
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.short.text).toBe('\u4E00'.repeat(4))
  })

  it('ranks only attacks that fit the length budget', () => {
    const report = analyse(parse('(?:a{20})+b'))
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.cause).toBe('retries')
    expect(report.short.text).toBe('aaaa!')
  })

  it('analyses a repeat of a huge bounded repeat', () => {
    const report = analyse(parse('(?:a{1000000})+b'))
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.cause).toBe('retries')
    expect(report.short.text).toBe('aaaa!')
  })

  it('gives up when the long attack is not clearly worse', () => {
    expect(analyse(parse('(?:a|a)+b'), { maxLength: 5 })).toEqual({ unsafe: false })
  })
})
