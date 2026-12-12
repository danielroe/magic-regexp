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
    summary: 'The search start for an end-anchored class that can match an astral code point can land inside a surrogate pair, so a match can be missed.',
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

/** Whether a class or class member matches a code point above U+FFFF on its own. */
function isAstralMember(node: AST.Node): boolean {
  switch (node.type) {
    case 'Character':
      return node.value > 0xFFFF
    case 'CharacterClassRange':
      return node.max.value > 0xFFFF
    case 'CharacterSet':
      return node.kind === 'any' || node.kind === 'property' || node.negate
    case 'CharacterClass':
      return node.negate && node.elements.length > 0
    case 'ExpressionCharacterClass':
      return node.negate
    default:
      return false
  }
}

/** The ids of classes that can match a code point above U+FFFF. */
function astralClassIds(parsed: ParsedRegExp): number[] {
  const ids = new Set<number>()
  for (const node of parsed.nodes) {
    if (!isAstralMember(node))
      continue
    for (let parent: AST.Node | null = node; parent; parent = parent.parent) {
      if (parent.type === 'CharacterClass' || parent.type === 'ExpressionCharacterClass')
        ids.add(parsed.ids.get(parent)!)
    }
  }
  return [...ids].sort((a, b) => a - b)
}

/** The end assertions that finish each top-level alternative, looking inside trailing groups. */
function endAnchorIds(parsed: ParsedRegExp): number[] {
  const ids: number[] = []
  const collect = (node: AST.Node | undefined): void => {
    if (!node)
      return
    if (node.type === 'Assertion') {
      if (node.kind === 'end')
        ids.push(parsed.ids.get(node)!)
      return
    }
    if (node.type !== 'Group' && node.type !== 'CapturingGroup')
      return
    for (const alternative of node.alternatives) collect(alternative.elements.at(-1))
  }
  for (const alternative of parsed.pattern.alternatives) collect(alternative.elements.at(-1))
  return ids
}

/** The ids of unbounded lazy quantifiers and of the first assertion after each one. */
function lazyQuantifierIds(parsed: ParsedRegExp): number[] {
  const assertions = new Map<AST.Node, AST.Assertion[]>()
  for (const node of parsed.nodes) {
    if (node.type !== 'Assertion')
      continue
    const alternative = topLevelAlternative(node)
    const collected = assertions.get(alternative)
    if (collected)
      collected.push(node)
    else
      assertions.set(alternative, [node])
  }

  const ids: number[] = []
  for (const [id, node] of parsed.nodes.entries()) {
    if (node.type !== 'Quantifier' || node.greedy || node.max !== Infinity)
      continue
    const assertion = assertions.get(topLevelAlternative(node))?.find(assertion => assertion.start >= node.end)
    if (assertion)
      ids.push(id, parsed.ids.get(assertion)!)
  }
  return ids
}

/** The alternative of the pattern that holds `node`, whose elements are matched in one pass. */
function topLevelAlternative(node: AST.Node): AST.Node {
  let alternative = node
  while (alternative.parent!.type !== 'Pattern')
    alternative = alternative.parent!
  return alternative
}

/** The known engine bugs whose conditions the pattern meets. */
export function findEngineBugs(parsed: ParsedRegExp): EngineBug[] {
  const unicode = parsed.flags.unicode || parsed.flags.unicodeSets
  const endAnchors = endAnchorIds(parsed)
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
