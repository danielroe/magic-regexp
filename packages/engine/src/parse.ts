import type { AST } from '@eslint-community/regexpp'
import type { Feature } from './features'

import { RegExpParser } from '@eslint-community/regexpp'
import { detectFeatures } from './features'

export interface ParsedRegExp {
  /** The pattern text. `start`/`end` of every node are UTF-16 offsets into this string. */
  source: string
  flags: AST.Flags
  pattern: AST.Pattern
  /** Every node under `pattern`, indexed by node id. Ids are assigned in preorder with children in source order, so the pattern is `0`. */
  nodes: readonly AST.Node[]
  ids: ReadonlyMap<AST.Node, number>
  /** Capturing groups in source order of their opening parenthesis. Capture number is index + 1. */
  groups: readonly AST.CapturingGroup[]
  features: ReadonlySet<Feature>
}

/**
 * Parse ES2025 regular expression source (Annex B included) and annotate the AST with node ids, capture numbers and the features in use.
 *
 * @throws {import('@eslint-community/regexpp').RegExpSyntaxError} when the pattern or flags are invalid.
 */
export function parse(source: string, flags = ''): ParsedRegExp {
  const parser = new RegExpParser({ ecmaVersion: 2025 })
  const parsedFlags = parser.parseFlags(flags)
  const pattern = parser.parsePattern(source, 0, source.length, {
    unicode: parsedFlags.unicode,
    unicodeSets: parsedFlags.unicodeSets,
  })

  const nodes: AST.Node[] = []
  const ids = new Map<AST.Node, number>()
  const groups: AST.CapturingGroup[] = []
  const stack: AST.Node[] = [pattern]
  while (stack.length) {
    const node = stack.pop()!
    ids.set(node, nodes.length)
    nodes.push(node)
    if (node.type === 'CapturingGroup')
      groups.push(node)
    const children = childNodes(node)
    for (let i = children.length - 1; i >= 0; i--)
      stack.push(children[i]!)
  }

  return {
    source,
    flags: parsedFlags,
    pattern,
    nodes,
    ids,
    groups,
    features: detectFeatures(nodes, parsedFlags),
  }
}

/** Direct children of a node in source order. */
export function childNodes(node: AST.Node): readonly AST.Node[] {
  switch (node.type) {
    case 'RegExpLiteral':
      return [node.pattern, node.flags]
    case 'Pattern':
    case 'CapturingGroup':
    case 'ClassStringDisjunction':
      return node.alternatives
    case 'Group':
      return node.modifiers
        ? [node.modifiers, ...node.alternatives]
        : node.alternatives
    case 'Assertion':
      return node.kind === 'lookahead' || node.kind === 'lookbehind'
        ? node.alternatives
        : []
    case 'Alternative':
    case 'StringAlternative':
    case 'CharacterClass':
      return node.elements
    case 'Quantifier':
      return [node.element]
    case 'CharacterClassRange':
      return [node.min, node.max]
    case 'ExpressionCharacterClass':
      return [node.expression]
    case 'ClassIntersection':
    case 'ClassSubtraction':
      return [node.left, node.right]
    case 'Modifiers':
      return node.remove
        ? [node.add, node.remove]
        : [node.add]
    default:
      return []
  }
}
