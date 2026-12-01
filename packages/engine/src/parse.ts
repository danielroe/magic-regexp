import type { AST } from '@eslint-community/regexpp'
import type { Feature } from './features'

import { RegExpParser } from '@eslint-community/regexpp'
import { detectFeatures } from './features'

/** The modifier flags a `(?ims-ims:...)` group can change, as they stand at one node. */
export interface EffectiveFlags {
  /** Whether literals, classes, `\w`, `\b` and backreferences fold case. */
  ignoreCase: boolean
  /** Whether `^` and `$` also match beside a line terminator. */
  multiline: boolean
  /** Whether `.` matches a line terminator. */
  dotAll: boolean
}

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
  /** The `i`, `m` and `s` flags in effect at `node`: the pattern's flags with the modifiers of every enclosing group applied, innermost last. */
  flagsAt: (node: AST.Node) => EffectiveFlags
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

  const effective = new Map<AST.Node, EffectiveFlags>()

  function flagsAt(node: AST.Node): EffectiveFlags {
    const known = effective.get(node)
    if (known)
      return known
    const enclosing: AST.Modifiers[] = []
    let current: AST.Node | null = node
    while (current && current.type !== 'Pattern') {
      if (current.type === 'Group' && current.modifiers)
        enclosing.push(current.modifiers)
      current = current.parent
    }
    const flags: EffectiveFlags = {
      ignoreCase: parsedFlags.ignoreCase,
      multiline: parsedFlags.multiline,
      dotAll: parsedFlags.dotAll,
    }
    for (let index = enclosing.length - 1; index >= 0; index--) {
      const { add, remove } = enclosing[index]!
      if (add.ignoreCase || remove?.ignoreCase)
        flags.ignoreCase = add.ignoreCase
      if (add.multiline || remove?.multiline)
        flags.multiline = add.multiline
      if (add.dotAll || remove?.dotAll)
        flags.dotAll = add.dotAll
    }
    effective.set(node, flags)
    return flags
  }

  return {
    source,
    flags: parsedFlags,
    pattern,
    nodes,
    ids,
    groups,
    features: detectFeatures(nodes, parsedFlags),
    flagsAt,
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
