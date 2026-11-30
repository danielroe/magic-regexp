import type { AST } from '@eslint-community/regexpp'
import { RegExpSyntaxError, visitRegExpAST } from '@eslint-community/regexpp'
import { describe, expect, it } from 'vitest'
import { childNodes, parse } from '../src'

describe('parse', () => {
  it('numbers nodes in preorder with children in source order', () => {
    const { nodes, ids, source } = parse('a(?:b|c)*')
    expect(nodes.map(node => `${node.type} ${source.slice(node.start, node.end)}`)).toEqual([
      'Pattern a(?:b|c)*',
      'Alternative a(?:b|c)*',
      'Character a',
      'Quantifier (?:b|c)*',
      'Group (?:b|c)',
      'Alternative b',
      'Character b',
      'Alternative c',
      'Character c',
    ])
    nodes.forEach((node, id) => expect(ids.get(node)).toBe(id))
  })

  it('gives every node an id, whatever the syntax', () => {
    const { nodes, pattern } = parse(String.raw`(?i-s:^[\p{L}--[[a-z]&&[a-c]]--\q{ab|c}]+?(?<=\d)$)|(?<n>.)\k<n>\1\b`, 'v')
    const visited: AST.Node[] = []
    visitRegExpAST(pattern, new Proxy({}, {
      get: (_, handler: string) => handler.endsWith('Enter')
        ? (node: AST.Node) => visited.push(node)
        : undefined,
    }))
    expect(nodes).toHaveLength(visited.length)
    expect(nodes.every((node, id) => node === visited[id])).toBe(true)
    for (const node of nodes)
      expect(childNodes(node).every(child => child.parent === node)).toBe(true)
    expect(nodes.map(node => node.type)).toEqual(expect.arrayContaining([
      'Modifiers',
      'ModifierFlags',
      'ExpressionCharacterClass',
      'ClassSubtraction',
      'ClassStringDisjunction',
      'StringAlternative',
      'Backreference',
    ]))
  })

  it('numbers capturing groups by their opening parenthesis', () => {
    const { groups } = parse('((a)|(?<b>b))(?:c)(d)')
    expect(groups.map(group => group.raw)).toEqual([
      '((a)|(?<b>b))',
      '(a)',
      '(?<b>b)',
      '(d)',
    ])
  })

  it('keeps offsets relative to the source and exposes the flags', () => {
    const { pattern, flags } = parse('ab', 'dgimsuy')
    expect(pattern).toMatchObject({ start: 0, end: 2 })
    expect(flags).toMatchObject({
      hasIndices: true,
      global: true,
      ignoreCase: true,
      multiline: true,
      dotAll: true,
      unicode: true,
      sticky: true,
      unicodeSets: false,
    })
  })

  it.each([
    [
      'a',
      '',
      ['literal'],
    ],
    [
      'a|b',
      'g',
      ['alternation', 'flag-g', 'literal'],
    ],
    [
      '(?:a)*?',
      '',
      [
        'group',
        'lazy',
        'literal',
        'quantifier',
      ],
    ],
    [
      '(a)(?<n>b)',
      'd',
      [
        'capture',
        'flag-d',
        'literal',
        'named-capture',
      ],
    ],
    [
      '(?<n>a)|(?<n>b)',
      '',
      [
        'alternation',
        'duplicate-named-capture',
        'literal',
        'named-capture',
      ],
    ],
    [
      String.raw`(a)\1\k<n>(?<n>)`,
      '',
      [
        'backreference',
        'capture',
        'literal',
        'named-backreference',
        'named-capture',
      ],
    ],
    [
      String.raw`.\d[a-z\s]`,
      's',
      [
        'class',
        'class-escape',
        'dot',
        'flag-s',
      ],
    ],
    [
      String.raw`^\b$`,
      'my',
      [
        'anchor',
        'flag-m',
        'flag-y',
        'word-boundary',
      ],
    ],
    [
      '(?=a)(?<!b|c)',
      '',
      [
        'alternation',
        'literal',
        'lookahead',
        'lookbehind',
      ],
    ],
    [
      String.raw`\p{L}`,
      'iu',
      ['flag-i', 'flag-u', 'property'],
    ],
    [
      '(?i:a)',
      '',
      ['group', 'literal', 'modifiers'],
    ],
    [
      '(?:a|b)',
      '',
      ['alternation', 'group', 'literal'],
    ],
    [
      '(a|b)',
      '',
      ['alternation', 'capture', 'literal'],
    ],
    [
      '(?<n>a|b)',
      '',
      ['alternation', 'literal', 'named-capture'],
    ],
    [
      'a*',
      '',
      ['literal', 'quantifier'],
    ],
    [
      '[a]+',
      '',
      ['class', 'quantifier'],
    ],
    [
      '[a--b]',
      'v',
      ['class', 'class-set-operation', 'flag-v'],
    ],
    [
      '[a--b]?',
      'v',
      [
        'class',
        'class-set-operation',
        'flag-v',
        'quantifier',
      ],
    ],
    [
      '[[a-z]--b]',
      'v',
      [
        'class',
        'class-nested',
        'class-set-operation',
        'flag-v',
      ],
    ],
    [
      '[a[b--c]]',
      'v',
      [
        'class',
        'class-nested',
        'class-set-operation',
        'flag-v',
      ],
    ],
    [
      String.raw`[\q{ab}]`,
      'v',
      ['class', 'class-string', 'flag-v'],
    ],
    [
      String.raw`\p{RGI_Emoji}`,
      'v',
      ['class-string', 'flag-v'],
    ],
  ])('detects the features of /%s/%s', (source, flags, expected) => {
    expect([
      ...parse(source, flags).features,
    ].sort()).toEqual(expected)
  })

  it('throws the syntax error of the parser for an invalid pattern or flags', () => {
    expect(() => parse('(')).toThrow(RegExpSyntaxError)
    expect(() => parse('a', 'gg')).toThrow(RegExpSyntaxError)
    expect(() => parse(String.raw`\p{L}`, 'uv')).toThrow(RegExpSyntaxError)
  })
})
