import type { AST } from '@eslint-community/regexpp'
import type { FactsApi } from './facts'

/** A prefix, pump and suffix that together make the interpreter do the most work it can on the pattern. */
export interface Attack {
  prefix: string
  pump: string
  /** The node the pump character came from, for quoting. */
  pumpNode: AST.Node
  suffix: string
}

const suffixes = ['', '!', '\u0000', '\n']

/** The suffixes worth appending to a run of the pump character to force the match to fail. */
export const attackSuffixes: readonly string[] = suffixes

/** Longest prefix an attack can use, in code points. */
export const MAX_PREFIX = 32

/**
 * A shortest string the pattern accepts before `target`, built from each alternative the target sits in.
 * `null` when a part of it cannot be sampled, or when it is longer than any attack string may be.
 */
export function prefixFor(target: AST.Node, facts: FactsApi, avoid: ReadonlySet<number>): string | null {
  const chain: AST.Node[] = []
  for (let node: AST.Node | null | undefined = target; node && node.type !== 'Pattern'; node = node.parent)
    chain.push(node)
  const text: number[] = []
  for (let index = chain.length - 1; index > 0; index--) {
    const parent = chain[index]!
    const child = chain[index - 1]!
    if (parent.type === 'Alternative') {
      for (const element of parent.elements) {
        if (element === child)
          break
        const part = facts.shortest(element, avoid)
        if (!part)
          return null
        text.push(...part)
      }
      if (text.length > MAX_PREFIX)
        return null
    }
    else if (parent.type === 'Quantifier' && parent.min > 1) {
      const part = facts.shortest(parent.element, avoid)
      if (!part)
        return null
      if (text.length + part.length * (parent.min - 1) > MAX_PREFIX)
        return null
      if (part.length) {
        for (let count = 0; count < parent.min - 1; count++)
          text.push(...part)
      }
    }
  }
  return String.fromCodePoint(...text)
}

/** The attack string at one pump count. */
export function attackText(attack: Attack, repeats: number): string {
  return `${attack.prefix}${attack.pump.repeat(repeats)}${attack.suffix}`
}
