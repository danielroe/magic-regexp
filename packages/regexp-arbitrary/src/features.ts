import type { AST } from '@eslint-community/regexpp'

import { RegExpParser, visitRegExpAST } from '@eslint-community/regexpp'

/** Every syntax feature a generated pattern can use. */
export const FEATURES = [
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

export type Feature = (typeof FEATURES)[number]

const FLAG_FEATURES: Record<string, Feature> = {
  d: 'flag-d',
  g: 'flag-g',
  i: 'flag-i',
  m: 'flag-m',
  s: 'flag-s',
  u: 'flag-u',
  v: 'flag-v',
  y: 'flag-y',
}

export function flagFeature(flag: string): Feature | undefined {
  return FLAG_FEATURES[flag]
}

export function featuresOf(source: string, flags = ''): Set<Feature> {
  return featuresOfPattern(parsePattern(source, flags), flags)
}

const parser = new RegExpParser({ ecmaVersion: 2025 })

export function parsePattern(source: string, flags: string): AST.Pattern {
  return parser.parsePattern(source, 0, source.length, {
    unicode: flags.includes('u'),
    unicodeSets: flags.includes('v'),
  })
}

/** Which of {@link FEATURES} the pattern uses, read from the AST. */
export function featuresOfPattern(pattern: AST.Pattern, flags: string): Set<Feature> {
  const features = new Set<Feature>()
  const names = new Set<string>()
  let classes = 0

  for (const flag of flags) {
    const feature = flagFeature(flag)
    if (feature !== undefined)
      features.add(feature)
  }

  visitRegExpAST(pattern, {
    onAlternativeEnter(node) {
      if (node.parent.alternatives.length > 1)
        features.add('alternation')
    },
    onAssertionEnter(node) {
      if (node.kind === 'start' || node.kind === 'end')
        features.add('anchor')
      else if (node.kind === 'word')
        features.add('word-boundary')
      else
        features.add(node.kind)
    },
    onBackreferenceEnter(node) {
      features.add(typeof node.ref === 'number'
        ? 'backreference'
        : 'named-backreference')
    },
    onCapturingGroupEnter(node) {
      if (node.name === null) {
        features.add('capture')
        return
      }
      features.add('named-capture')
      if (names.has(node.name))
        features.add('duplicate-named-capture')
      names.add(node.name)
    },
    onCharacterEnter() {
      features.add('literal')
    },
    onCharacterClassEnter() {
      if (classes > 0)
        features.add('class-nested')
      features.add('class')
      classes += 1
    },
    onCharacterClassLeave() {
      classes -= 1
    },
    onExpressionCharacterClassEnter() {
      if (classes > 0)
        features.add('class-nested')
      features.add('class')
      features.add('class-set-operation')
      classes += 1
    },
    onExpressionCharacterClassLeave() {
      classes -= 1
    },
    onCharacterSetEnter(node) {
      if (node.kind === 'any') {
        features.add('dot')
        return
      }
      if (node.kind === 'property') {
        features.add('property')
        if (node.strings)
          features.add('class-string')
        return
      }
      features.add('class-escape')
    },
    onClassStringDisjunctionEnter() {
      features.add('class-string')
    },
    onGroupEnter(node) {
      features.add(node.modifiers === null
        ? 'group'
        : 'modifiers')
    },
    onQuantifierEnter(node) {
      features.add('quantifier')
      if (!node.greedy)
        features.add('lazy')
    },
  })

  return features
}
