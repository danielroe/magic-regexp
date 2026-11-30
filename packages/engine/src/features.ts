import type { AST } from '@eslint-community/regexpp'

/**
 * Everything a pattern can use that the engine has to implement.
 * A pattern compiles only when each of its features is in `supportedFeatures`.
 */
export const features = [
  'literal',
  'alternation',
  'group',
  'quantifier',
  'lazy',
  'capture',
  'named-capture',
  'duplicate-named-capture',
  'backreference',
  'named-backreference',
  'dot',
  'class-escape',
  'class',
  'anchor',
  'word-boundary',
  'lookahead',
  'lookbehind',
  'property',
  'modifiers',
  'class-nested',
  'class-set-operation',
  'class-string',
  'flag-d',
  'flag-g',
  'flag-i',
  'flag-m',
  'flag-s',
  'flag-u',
  'flag-v',
  'flag-y',
] as const

export type Feature = typeof features[number]

export function detectFeatures(nodes: readonly AST.Node[], flags: AST.Flags): Set<Feature> {
  const found = new Set<Feature>()
  if (flags.hasIndices)
    found.add('flag-d')
  if (flags.global)
    found.add('flag-g')
  if (flags.ignoreCase)
    found.add('flag-i')
  if (flags.multiline)
    found.add('flag-m')
  if (flags.dotAll)
    found.add('flag-s')
  if (flags.unicode)
    found.add('flag-u')
  if (flags.unicodeSets)
    found.add('flag-v')
  if (flags.sticky)
    found.add('flag-y')

  const names = new Set<string>()
  for (const node of nodes) {
    switch (node.type) {
      case 'Pattern':
        if (node.alternatives.length > 1)
          found.add('alternation')
        break
      case 'Group':
        found.add('group')
        if (node.modifiers)
          found.add('modifiers')
        if (node.alternatives.length > 1)
          found.add('alternation')
        break
      case 'CapturingGroup':
        if (node.name === null) {
          found.add('capture')
        }
        else {
          found.add('named-capture')
          if (names.has(node.name))
            found.add('duplicate-named-capture')
          names.add(node.name)
        }
        if (node.alternatives.length > 1)
          found.add('alternation')
        break
      case 'Quantifier':
        found.add('quantifier')
        if (!node.greedy)
          found.add('lazy')
        break
      case 'Character':
        if (node.parent.type === 'Alternative' || node.parent.type === 'Quantifier')
          found.add('literal')
        break
      case 'CharacterSet':
        if (node.kind === 'any')
          found.add('dot')
        else if (node.kind === 'property')
          found.add(node.strings ? 'class-string' : 'property')
        else
          found.add('class-escape')
        break
      case 'CharacterClass':
        found.add(node.parent.type === 'Alternative' || node.parent.type === 'Quantifier'
          ? 'class'
          : 'class-nested')
        break
      case 'ExpressionCharacterClass':
        found.add(node.parent.type === 'Alternative' || node.parent.type === 'Quantifier'
          ? 'class'
          : 'class-nested')
        found.add('class-set-operation')
        break
      case 'ClassStringDisjunction':
        found.add('class-string')
        break
      case 'Backreference':
        found.add(typeof node.ref === 'number'
          ? 'backreference'
          : 'named-backreference')
        break
      case 'Assertion':
        if (node.kind === 'word') {
          found.add('word-boundary')
        }
        else if (node.kind !== 'lookahead' && node.kind !== 'lookbehind') {
          found.add('anchor')
        }
        else {
          found.add(node.kind)
          if (node.alternatives.length > 1)
            found.add('alternation')
        }
        break
    }
  }
  return found
}
