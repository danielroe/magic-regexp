import type { Feature } from '@magic-regexp/engine'
import type { Browser } from './types'

interface FeatureName {
  /** How the feature is named at the start of a sentence. */
  name: string
  /** Whether `name` takes a plural verb. */
  plural: boolean
}

/** The name each feature goes by in a sentence. */
export const featureNames: Record<Feature, FeatureName> = {
  'literal': { name: 'A literal character', plural: false },
  'alternation': { name: 'Alternation', plural: false },
  'group': { name: 'A non-capturing group', plural: false },
  'quantifier': { name: 'A quantifier', plural: false },
  'lazy': { name: 'A lazy quantifier', plural: false },
  'capture': { name: 'A capturing group', plural: false },
  'named-capture': { name: 'Named capture groups', plural: true },
  'duplicate-named-capture': { name: 'Duplicate named groups', plural: true },
  'backreference': { name: 'A numbered backreference', plural: false },
  'named-backreference': { name: 'A named backreference', plural: false },
  'dot': { name: 'The dot', plural: false },
  'class-escape': { name: 'A character class escape', plural: false },
  'class': { name: 'A character class', plural: false },
  'anchor': { name: 'The `^` and `$` anchors', plural: true },
  'word-boundary': { name: 'A word boundary assertion', plural: false },
  'lookahead': { name: 'A lookahead assertion', plural: false },
  'lookbehind': { name: 'Lookbehind', plural: false },
  'property': { name: 'Unicode property escapes', plural: true },
  'modifiers': { name: 'Modifier groups', plural: true },
  'class-nested': { name: 'Nested character classes', plural: true },
  'class-set-operation': { name: 'Set operations in character classes', plural: true },
  'class-string': { name: 'String disjunctions in character classes', plural: true },
  'flag-d': { name: 'The `d` flag', plural: false },
  'flag-g': { name: 'The `g` flag', plural: false },
  'flag-i': { name: 'The `i` flag', plural: false },
  'flag-m': { name: 'The `m` flag', plural: false },
  'flag-s': { name: 'The `s` flag', plural: false },
  'flag-u': { name: 'The `u` flag', plural: false },
  'flag-v': { name: 'The `v` flag', plural: false },
  'flag-y': { name: 'The `y` flag', plural: false },
}

/** The name each browser goes by in a sentence. */
export const browserNames: Record<Browser, string> = {
  chrome: 'Chrome',
  edge: 'Edge',
  firefox: 'Firefox',
  safari: 'Safari',
  safariIos: 'Safari on iOS',
  node: 'Node',
}
