import type { Feature, ParsedRegExp } from '@magic-regexp/engine'

/**
 * The node ids that use each feature the pattern has, keyed by feature.
 * Features from flags have no nodes, and every feature of the pattern has an entry.
 */
export function nodesByFeature(parsed: ParsedRegExp): Map<Feature, number[]> {
  const found = new Map<Feature, number[]>([...parsed.features].map(feature => [feature, []]))
  const add = (feature: Feature, id: number): void => {
    found.get(feature)!.push(id)
  }
  const names = new Map<string, number[]>()

  for (const [id, node] of parsed.nodes.entries()) {
    switch (node.type) {
      case 'Pattern':
        if (node.alternatives.length > 1)
          add('alternation', id)
        break
      case 'Group':
        add('group', id)
        if (node.modifiers)
          add('modifiers', id)
        if (node.alternatives.length > 1)
          add('alternation', id)
        break
      case 'CapturingGroup':
        if (node.name === null) {
          add('capture', id)
        }
        else {
          add('named-capture', id)
          names.set(node.name, [
            ...(names.get(node.name) ?? []),
            id,
          ])
        }
        if (node.alternatives.length > 1)
          add('alternation', id)
        break
      case 'Quantifier':
        add('quantifier', id)
        if (!node.greedy)
          add('lazy', id)
        break
      case 'Character':
        if (node.parent.type === 'Alternative' || node.parent.type === 'Quantifier')
          add('literal', id)
        break
      case 'CharacterSet':
        if (node.kind === 'any') {
          add('dot', id)
        }
        else if (node.kind === 'property') {
          add(node.strings ? 'class-string' : 'property', id)
        }
        else {
          add('class-escape', id)
        }
        break
      case 'CharacterClass':
        add(node.parent.type === 'Alternative' || node.parent.type === 'Quantifier'
          ? 'class'
          : 'class-nested', id)
        break
      case 'ExpressionCharacterClass':
        add(node.parent.type === 'Alternative' || node.parent.type === 'Quantifier'
          ? 'class'
          : 'class-nested', id)
        add('class-set-operation', id)
        break
      case 'ClassStringDisjunction':
        add('class-string', id)
        break
      case 'Backreference':
        add(typeof node.ref === 'number'
          ? 'backreference'
          : 'named-backreference', id)
        break
      case 'Assertion':
        if (node.kind === 'word') {
          add('word-boundary', id)
        }
        else if (node.kind === 'lookahead' || node.kind === 'lookbehind') {
          add(node.kind, id)
          if (node.alternatives.length > 1)
            add('alternation', id)
        }
        else {
          add('anchor', id)
        }
        break
    }
  }

  for (const ids of names.values()) {
    if (ids.length > 1) {
      for (const id of ids)
        add('duplicate-named-capture', id)
    }
  }
  const duplicates = found.get('duplicate-named-capture')
  if (duplicates)
    duplicates.sort((a, b) => a - b)

  return found
}
