import { parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { compat } from '../src'
import { findEngineBugs } from '../src/engine-bugs'

describe('the modifier-flag leak', () => {
  it('reports every modifier group', () => {
    expect(findEngineBugs(parse('(?i:a)b')).map(bug => [bug.id, bug.nodes])).toEqual([
      [
        'modifier-flag-leak',
        [2],
      ],
    ])
    expect(findEngineBugs(parse('(?i:a)(?-m:b)')).map(bug => [bug.id, bug.nodes])).toEqual([
      [
        'modifier-flag-leak',
        [2, 7],
      ],
    ])
  })

  it('is reported with the V8, Chrome and Node versions that have the fix', () => {
    expect(findEngineBugs(parse('(?i:a)'))[0]).toEqual({
      id: 'modifier-flag-leak',
      engine: 'V8',
      fixedIn: '15.4',
      chrome: '154',
      node: '27',
      nodes: [2],
      summary: 'Modifier flags can reach atoms outside their group, so a match can differ.',
    })
  })

  it('is not reported without a modifier group', () => {
    expect(findEngineBugs(parse('(?:a)(?<name>b)'))).toEqual([])
  })
})

describe('the surrogate-pair search', () => {
  it('reports a negated word boundary under u and under v', () => {
    expect(findEngineBugs(parse('\\B', 'u')).map(bug => [
      bug.id,
      bug.nodes,
      bug.fixedIn,
      bug.node,
    ])).toEqual([
      [
        'unicode-search-in-surrogate-pair',
        [2],
        '15.9',
        null,
      ],
    ])
    expect(findEngineBugs(parse('\\B', 'v')).map(bug => [bug.id, bug.nodes])).toEqual([
      [
        'unicode-search-in-surrogate-pair',
        [2],
      ],
    ])
    expect(findEngineBugs(parse('\\B\\B', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 3],
    ])
  })

  it('is not reported for a word boundary, or without unicode mode', () => {
    expect(findEngineBugs(parse('\\b', 'u'))).toEqual([])
    expect(findEngineBugs(parse('\\B'))).toEqual([])
  })
})

describe('the end-anchored astral class', () => {
  it('reports the class and the end anchor', () => {
    expect(findEngineBugs(parse('[\\u{1F600}]$', 'u')).map(bug => [
      bug.id,
      bug.nodes,
      bug.fixedIn,
      bug.node,
    ])).toEqual([
      [
        'end-anchored-astral-class',
        [2, 4],
        '15.9',
        null,
      ],
    ])
    expect(findEngineBugs(parse('[a-\\u{1F64F}]$', 'v')).map(bug => bug.nodes)).toEqual([
      [2, 6],
    ])
    expect(findEngineBugs(parse('[^x\\q{😀}]$', 'v')).map(bug => bug.nodes)).toEqual([
      [2, 7],
    ])
    expect(findEngineBugs(parse('[\\u{1F600}][\\u{1F601}]$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 4, 6],
    ])
    expect(findEngineBugs(parse('[[\\u{1F600}]]$', 'v')).map(bug => bug.nodes)).toEqual([
      [2, 3, 5],
    ])
  })

  it('reports a class that reaches an astral code point through a negated class, an escape or a property', () => {
    expect(findEngineBugs(parse('[^a-z]$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 6],
    ])
    expect(findEngineBugs(parse('[\\S]$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 4],
    ])
    expect(findEngineBugs(parse('[\\W]$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 4],
    ])
    expect(findEngineBugs(parse('[^\\d]$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 4],
    ])
    expect(findEngineBugs(parse('[\\s\\S]$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 5],
    ])
    expect(findEngineBugs(parse('[\\P{L}]$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 4],
    ])
    expect(findEngineBugs(parse('[\\p{Emoji}]$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 4],
    ])
    expect(findEngineBugs(parse('[\\u{1F600}](?:$)', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 6],
    ])
    expect(findEngineBugs(parse('[\\u{1F600}]($)', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 6],
    ])
    expect(findEngineBugs(parse('[\\u{1F600}](?:x$|)', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 7],
    ])
    expect(findEngineBugs(parse('[^a-z]$', 'v')).map(bug => bug.nodes)).toEqual([
      [2, 6],
    ])
    expect(findEngineBugs(parse('[^a--b]$', 'v')).map(bug => bug.nodes)).toEqual([
      [2, 6],
    ])
    expect(findEngineBugs(parse('[[^a-z]]$', 'v')).map(bug => bug.nodes)).toEqual([
      [2, 3, 7],
    ])
  })

  it('reports every anchor a trailing group ends with', () => {
    expect(findEngineBugs(parse('[\\u{1F600}](?:a$|b$)', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 7, 10],
    ])
    expect(findEngineBugs(parse('[\\u{1F600}](?:a$|b$)$', 'u')).map(bug => bug.nodes)).toEqual([
      [2, 11],
    ])
  })

  it('is not reported without an astral member, without an end anchor or outside unicode mode', () => {
    expect(findEngineBugs(parse('[a-z]$', 'u'))).toEqual([])
    expect(findEngineBugs(parse('[\\u{1F600}]', 'u'))).toEqual([])
    expect(findEngineBugs(parse('[\\u{1F600}]$'))).toEqual([])
    expect(findEngineBugs(parse('[\\d]$', 'u'))).toEqual([])
    expect(findEngineBugs(parse('[a--b]$', 'v'))).toEqual([])
    expect(findEngineBugs(parse('.$', 'u'))).toEqual([])
    expect(findEngineBugs(parse('\\S$', 'u'))).toEqual([])
    expect(findEngineBugs(parse('\\P{L}$', 'u'))).toEqual([])
    expect(findEngineBugs(parse('[^]$', 'u'))).toEqual([])
    expect(findEngineBugs(parse('[\\u{1F600}](?:x|y)', 'u'))).toEqual([])
  })
})

describe('the lazy quantifier before an assertion', () => {
  it('reports the quantifier and the first assertion after it', () => {
    expect(findEngineBugs(parse('[^]*?x^|')).map(bug => [
      bug.id,
      bug.nodes,
      bug.fixedIn,
      bug.node,
    ])).toEqual([
      [
        'lazy-quantifier-before-assertion',
        [2, 5],
        '15.7',
        null,
      ],
    ])
    expect(findEngineBugs(parse('a*?\\b')).map(bug => bug.nodes)).toEqual([
      [2, 4],
    ])
    expect(findEngineBugs(parse('a*?b*?\\b')).map(bug => bug.nodes)).toEqual([
      [2, 4, 6],
    ])
    expect(findEngineBugs(parse('(?:a*?^)*?$')).map(bug => bug.nodes)).toEqual([
      [2, 5, 7, 8],
    ])
  })

  it('reports an assertion inside a later group or after the group around the quantifier', () => {
    expect(findEngineBugs(parse('[^]*?(?:x^)|')).map(bug => bug.nodes)).toEqual([
      [2, 7],
    ])
    expect(findEngineBugs(parse('(?:[^]*?x)^|')).map(bug => bug.nodes)).toEqual([
      [4, 7],
    ])
    expect(findEngineBugs(parse('[^]*?x(?:^)|')).map(bug => bug.nodes)).toEqual([
      [2, 7],
    ])
  })

  it('is not reported for a greedy or bounded quantifier, or without an assertion after it', () => {
    expect(findEngineBugs(parse('[^]*x^|'))).toEqual([])
    expect(findEngineBugs(parse('[^]{0,5}?x^|'))).toEqual([])
    expect(findEngineBugs(parse('[^]*?x'))).toEqual([])
    expect(findEngineBugs(parse('[^]*?x|^'))).toEqual([])
    expect(findEngineBugs(parse('^(?:a*?b)'))).toEqual([])
  })
})

describe('a plain pattern', () => {
  it('triggers no bug', () => {
    expect(compat(parse('a+b')).engineBugs).toEqual([])
  })
})
