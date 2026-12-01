import type { EffectiveFlags } from '../src'

import { describe, expect, it } from 'vitest'
import { compile, exec, parse } from '../src'

function match(source: string, flags: string, input: string): number[] | null {
  const { captures } = exec(compile(parse(source, flags)), input)
  return captures
    ? [...captures]
    : null
}

/** The flags in effect at the node with this source text, for the nodes of a small pattern. */
function effectiveFlags(source: string, flags: string): Record<string, EffectiveFlags> {
  const parsed = parse(source, flags)
  const effective: Record<string, EffectiveFlags> = {}
  for (const node of parsed.nodes)
    effective[parsed.source.slice(node.start, node.end)] = parsed.flagsAt(node)
  return effective
}

describe('modifiers', () => {
  it('gives every node the flags of the groups it sits in', () => {
    const flags = effectiveFlags('a(?-i:b(?s:c).)(?-m:d)^', 'im')
    const plain = { ignoreCase: true, multiline: true, dotAll: false }
    expect(flags.a).toEqual(plain)
    expect(flags.b).toEqual({ ignoreCase: false, multiline: true, dotAll: false })
    expect(flags.c).toEqual({ ignoreCase: false, multiline: true, dotAll: true })
    expect(flags['.']).toEqual({ ignoreCase: false, multiline: true, dotAll: false })
    expect(flags.d).toEqual({ ignoreCase: true, multiline: false, dotAll: false })
    expect(flags['^']).toEqual(plain)
  })

  it('lets the innermost group decide', () => {
    const flags = effectiveFlags('(?i:a(?-i:b)c)', '')
    expect(flags.a).toEqual({ ignoreCase: true, multiline: false, dotAll: false })
    expect(flags.b).toEqual({ ignoreCase: false, multiline: false, dotAll: false })
    expect(flags.c).toEqual({ ignoreCase: true, multiline: false, dotAll: false })
  })

  it('reads `i`, `m` and `s` from the group and not from the pattern', () => {
    expect(match('(?i:a)b', '', 'Ab')).toEqual([0, 2])
    expect(match('(?i:a)b', '', 'AB')).toBeNull()
    expect(match('(?s:.)', '', '\n')).toEqual([0, 1])
    expect(match('(?-s:.)', 's', '\n')).toBeNull()
    expect(match('(?s:.(?-s:.).)', '', '\n\n\n')).toBeNull()
    expect(match('(?m:^a)', '', 'b\na')).toEqual([2, 3])
    expect(match('(?-m:^a)', 'm', 'b\na')).toBeNull()
  })

  it('compares a backreference with the flags in effect where it is', () => {
    expect(match('(a)(?i:\\1)', '', 'aA')).toEqual([0, 2, 0, 1])
    expect(match('(?i:(a))\\1', '', 'aA')).toBeNull()
    expect(match('(?i:(a)\\1)', '', 'aA')).toEqual([0, 2, 0, 1])
  })

  it('folds word characters and boundaries where the modifier adds `i`', () => {
    expect(match('(?i:\\w)', 'u', '\u017F')).toEqual([0, 1])
    expect(match('\\w', 'u', '\u017F')).toBeNull()
    expect(match('(?-i:\\w)', 'iu', '\u017F')).toBeNull()
    expect(match('(?i:\\b)', 'gu', '\u017F')).toEqual([0, 0])
    expect(match('\\b', 'gu', '\u017F')).toBeNull()
  })

  it('folds a class member under the modifier', () => {
    expect(match('(?i:[a-z])', 'u', '\u212A')).toEqual([0, 1])
    expect(match('[a-z]', 'u', '\u212A')).toBeNull()
    expect(match('(?i:[^a])', '', 'A')).toBeNull()
  })

  it('applies the modifier to the body of a lookbehind', () => {
    expect(match('(?<=(?i:a))b', '', 'Ab')).toEqual([1, 2])
    expect(match('(?<=(?i:a))b', '', 'AB')).toBeNull()
  })
})
