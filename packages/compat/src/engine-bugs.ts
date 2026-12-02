import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { EngineBug, EngineBugId } from './types'

const catalogue: Record<EngineBugId, Omit<EngineBug, 'nodes'>> = {
  'modifier-flag-leak': {
    id: 'modifier-flag-leak',
    engine: 'V8',
    fixedIn: '15.4',
    chrome: '154',
    node: '27',
    summary: 'Modifier flags can reach atoms outside their group, so a match can differ.',
  },
  'unicode-search-in-surrogate-pair': {
    id: 'unicode-search-in-surrogate-pair',
    engine: 'V8',
    fixedIn: '15.9',
    chrome: '159',
    node: null,
    summary: 'A search can start between the two halves of a surrogate pair, so a match can be reported at the wrong index.',
  },
  'end-anchored-astral-class': {
    id: 'end-anchored-astral-class',
    engine: 'V8',
    fixedIn: '15.9',
    chrome: '159',
    node: null,
    summary: 'The search start for an end-anchored class with an astral member can land inside a surrogate pair, so a match can be missed.',
  },
  'lazy-quantifier-before-assertion': {
    id: 'lazy-quantifier-before-assertion',
    engine: 'V8',
    fixedIn: '15.7',
    chrome: '157',
    node: null,
    summary: 'A failed assertion after a lazy quantifier can end the match attempt instead of backtracking, so a match can be missed.',
  },
}

function idsWhere(parsed: ParsedRegExp, predicate: (node: AST.Node) => boolean): number[] {
  const ids: number[] = []
  for (const [id, node] of parsed.nodes.entries()) {
    if (predicate(node))
      ids.push(id)
  }
  return ids
}

function isNegatedWordBoundary(node: AST.Node): boolean {
  return node.type === 'Assertion' && node.kind === 'word' && node.negate
}

/** The ids of classes that hold a code point above U+FFFF. */
function astralClassIds(parsed: ParsedRegExp): number[] {
  const ids = new Set<number>()
  for (const node of parsed.nodes) {
    const astral = node.type === 'Character'
      ? node.value > 0xFFFF
      : node.type === 'CharacterClassRange' && node.max.value > 0xFFFF
    if (!astral)
      continue
    for (let parent: AST.Node | null = node.parent; parent; parent = parent.parent) {
      if (parent.type === 'CharacterClass' || parent.type === 'ExpressionCharacterClass') {
        ids.add(parsed.ids.get(parent)!)
        break
      }
    }
  }
  return [...ids].sort((a, b) => a - b)
}

/** The ids of unbounded lazy quantifiers and of the first assertion after each one. */
function lazyQuantifierIds(parsed: ParsedRegExp): number[] {
  const ids: number[] = []
  for (const [id, node] of parsed.nodes.entries()) {
    if (node.type !== 'Quantifier' || node.greedy || node.max !== Infinity)
      continue
    const { elements } = node.parent
    const assertion = elements.slice(elements.indexOf(node) + 1).find(element => element.type === 'Assertion')
    if (assertion)
      ids.push(id, parsed.ids.get(assertion)!)
  }
  return ids
}

/** The known engine bugs whose conditions the pattern meets. */
export function findEngineBugs(parsed: ParsedRegExp): EngineBug[] {
  const unicode = parsed.flags.unicode || parsed.flags.unicodeSets
  const endAnchors = parsed.pattern.alternatives.flatMap((alternative) => {
    const last = alternative.elements.at(-1)
    return last?.type === 'Assertion' && last.kind === 'end'
      ? [
          parsed.ids.get(last)!,
        ]
      : []
  })
  const astral = unicode
    ? astralClassIds(parsed)
    : []

  const candidates: [EngineBugId, number[]][] = [
    [
      'modifier-flag-leak',
      idsWhere(parsed, node => node.type === 'Group' && Boolean(node.modifiers)),
    ],
    [
      'unicode-search-in-surrogate-pair',
      unicode
        ? idsWhere(parsed, isNegatedWordBoundary)
        : [],
    ],
    [
      'end-anchored-astral-class',
      endAnchors.length > 0 && astral.length > 0
        ? [
            ...endAnchors,
            ...astral,
          ]
        : [],
    ],
    [
      'lazy-quantifier-before-assertion',
      lazyQuantifierIds(parsed),
    ],
  ]

  const bugs: EngineBug[] = []
  for (const [id, nodes] of candidates) {
    if (nodes.length === 0)
      continue
    bugs.push({
      ...catalogue[id],
      nodes: [
        ...new Set(nodes),
      ].sort((a, b) => a - b),
    })
  }
  return bugs
}
