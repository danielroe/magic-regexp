import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Edit } from './miss'
import type { Choice } from './plan'

/** One short sentence saying what a match is worth looking at for. */
export function matchReason(parsed: ParsedRegExp, choices: readonly Choice[]): string {
  let best: Choice | undefined
  let bestScore = 0
  for (const choice of choices) {
    const score = choiceScore(parsed, choice)
    if (score > bestScore) {
      bestScore = score
      best = choice
    }
  }
  return best === undefined
    ? 'matches the whole pattern'
    : choicePhrase(parsed, best)
}

/** One short sentence saying what a near miss does to its match. */
export function missReason(text: string, edit: Edit): string {
  const taken = text.slice(edit.at, edit.at + edit.size)
  switch (edit.kind) {
    case 'delete':
      return edit.size === 1
        ? missing(taken)
        : 'two characters missing'
    case 'insert':
      return `an extra ${named(edit.text)}`
    case 'replace':
      return edit.size === 1
        ? `${withArticle(named(edit.text))} in place of ${withArticle(named(taken))}`
        : `${withArticle(named(edit.text))} in place of two characters`
  }
}

/** How much a choice is worth saying out loud. Higher wins. */
function choiceScore(parsed: ParsedRegExp, choice: Choice): number {
  if (choice.kind === 'alternative') {
    return choice.value > 0
      ? 3
      : 0
  }
  const quantifier = parsed.nodes[choice.node] as AST.Quantifier
  if (quantifier.max !== Infinity && choice.value === quantifier.max && quantifier.max > quantifier.min)
    return 5
  return choice.value === quantifier.min + 1
    ? 2
    : 1
}

function choicePhrase(parsed: ParsedRegExp, choice: Choice): string {
  if (choice.kind === 'alternative')
    return `takes the ${ordinal(choice.value + 1)} alternative`
  const quantifier = parsed.nodes[choice.node] as AST.Quantifier
  const role = roleOf(quantifier.element)
  const bare = role.startsWith('the ')
    ? role.slice(4)
    : role
  if (choice.value === 0)
    return `skips the optional ${bare}`
  if (quantifier.max !== Infinity && choice.value === quantifier.max && quantifier.max > quantifier.min)
    return `repeats ${role} the most times allowed`
  if (choice.value === quantifier.min + 1)
    return `repeats ${role} once more than the minimum`
  return `repeats ${role} ${choice.value} times`
}

/** How a repeated element is spoken of, article included. */
function roleOf(node: AST.QuantifiableElement): string {
  switch (node.type) {
    case 'Character':
      return quoted(String.fromCodePoint(node.value))
    case 'CharacterSet':
      return setRole(node)
    case 'CharacterClass':
    case 'ExpressionCharacterClass':
      return 'the character class'
    case 'Group':
    case 'CapturingGroup':
      return 'the group'
    case 'Assertion':
      return 'the assertion'
    case 'Backreference':
      return 'the backreference'
  }
}

function setRole(node: AST.CharacterSet): string {
  switch (node.kind) {
    case 'digit':
      return node.negate ? 'the non-digit' : 'the digit'
    case 'word':
      return node.negate ? 'the non-word character' : 'the word character'
    case 'space':
      return node.negate ? 'the non-space' : 'the space'
    default:
      return 'the character'
  }
}

function ordinal(value: number): string {
  const rest = value % 100
  const suffix = rest >= 11 && rest <= 13
    ? 'th'
    : ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th'
  return `${value}${suffix}`
}

/** A literal a sample repeats, quoted when it prints. */
function quoted(char: string): string {
  return /^[\u0020-\u007E]$/.test(char)
    ? `"${char}"`
    : 'the character'
}

/** How a single character is named in a near miss. Punctuation keeps its quotes. */
function named(char: string): string {
  if ('0123456789'.includes(char))
    return 'digit'
  if (/^[A-Z]$/i.test(char))
    return 'letter'
  if (char === ' ')
    return 'space'
  return quoted(char) === 'the character'
    ? 'character'
    : `"${char}"`
}

function withArticle(name: string): string {
  return name.startsWith('"')
    ? name
    : `a ${name}`
}

function missing(char: string): string {
  const name = named(char)
  return name.startsWith('"')
    ? `${name} missing`
    : `one ${name} short`
}
