import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Explanation, Step, StepText } from './types'

import { describeCharacter, isCased, isPlainCharacter, rangeHasCase } from './characters'
import { flagsLine, modifierWords } from './flags'
import { describeProperty } from './properties'

/** The nodes a step, or a phrase inside a step, can describe. */
type DescribedNode
  = | AST.Assertion
    | AST.Backreference
    | AST.CapturingGroup
    | AST.Character
    | AST.CharacterClass
    | AST.CharacterClassRange
    | AST.CharacterSet
    | AST.ClassIntersection
    | AST.ClassStringDisjunction
    | AST.ClassSubtraction
    | AST.ExpressionCharacterClass
    | AST.Group
    | AST.Quantifier
    | AST.StringAlternative

/** Words for part of a step, plus the steps for anything that phrase leaves to its children. */
interface Phrase {
  text: StepText[]
  children: Step[]
}

/** One element of an alternative, written inline and as its own step. */
interface Part {
  text: StepText[]
  step: Step
}

/**
 * Read a parsed pattern as an ordered list of plain-English steps, nested for groups, choices,
 * lookarounds and repetition.
 */
export function explain(parsed: ParsedRegExp): Explanation {
  const idOf = (node: AST.Node): number => parsed.ids.get(node)!
  const captureNumbers = new Map<AST.CapturingGroup, number>(
    parsed.groups.map((group, index) => [group, index + 1]),
  )

  function leaf(text: string): Phrase {
    return {
      text: [text],
      children: [],
    }
  }

  function stepFrom(node: DescribedNode, phrase: Phrase): Step {
    return {
      node: idOf(node),
      start: node.start,
      end: node.end,
      text: phrase.text,
      children: phrase.children,
    }
  }

  function stepOf(node: DescribedNode): Step {
    return stepFrom(node, phraseOf(node))
  }

  function nothingStep(alternative: AST.Alternative): Step {
    return {
      node: idOf(alternative),
      start: alternative.start,
      end: alternative.end,
      text: ['nothing'],
      children: [],
    }
  }

  function inlineText(node: DescribedNode, phrase: Phrase): StepText[] {
    const [first] = phrase.text
    if (phrase.text.length !== 1 || typeof first !== 'string')
      return phrase.text
    return [
      {
        node: idOf(node),
        start: node.start,
        end: node.end,
        text: first,
      },
    ]
  }

  function caseSuffix(characters: readonly AST.Character[]): string {
    if (characters.length === 0 || !parsed.flagsAt(characters[0]!).ignoreCase)
      return ''
    return characters.some(character => isCased(character.value))
      ? ', ignoring case'
      : ''
  }

  function phraseOf(node: DescribedNode): Phrase {
    switch (node.type) {
      case 'Character':
        return leaf(describeCharacter(node.value) + caseSuffix([node]))

      case 'CharacterSet':
        return leaf(characterSetWords(node))

      case 'CharacterClassRange': {
        const suffix = parsed.flagsAt(node).ignoreCase && rangeHasCase(node.min.value, node.max.value)
          ? ', ignoring case'
          : ''
        return leaf(`a character from ${plainWords(node.min.value)} to ${plainWords(node.max.value)}${suffix}`)
      }

      case 'Backreference': {
        const target = typeof node.ref === 'number'
          ? `group ${node.ref}`
          : `group "${node.ref}"`
        return leaf(`the same text as ${target}${parsed.flagsAt(node).ignoreCase
          ? ', ignoring case'
          : ''}`)
      }

      case 'Quantifier': {
        const inner = phraseOf(node.element)
        return {
          text: [
            ...inlineText(node.element, inner),
            quantifierWords(node),
          ],
          children: inner.children,
        }
      }

      case 'CapturingGroup': {
        const label = node.name
          ? `"${node.name}"`
          : `group ${captureNumbers.get(node)!}`
        return {
          text: [`captured as ${label}${choiceWords(node.alternatives)}`],
          children: alternativeSteps(node.alternatives),
        }
      }

      case 'Group':
        if (node.modifiers) {
          return {
            text: [modifierWords(node.modifiers) + choiceWords(node.alternatives)],
            children: alternativeSteps(node.alternatives),
          }
        }
        return sequencePhrase(node.alternatives)

      case 'Assertion': {
        if (isLookaround(node)) {
          const words = node.kind === 'lookahead'
            ? (node.negate ? 'not followed by' : 'followed by')
            : (node.negate ? 'not preceded by' : 'preceded by')
          const choice = node.alternatives.length > 1
            ? ' one of these'
            : ''
          return {
            text: [words + choice],
            children: alternativeSteps(node.alternatives),
          }
        }
        if (node.kind === 'word')
          return leaf(node.negate ? 'not at a word boundary' : 'at a word boundary')
        const { multiline } = parsed.flagsAt(node)
        if (node.kind === 'start')
          return leaf(multiline ? 'at the start of a line' : 'at the start of the text')
        return leaf(multiline ? 'at the end of a line' : 'at the end of the text')
      }

      case 'CharacterClass':
        if (node.elements.length === 0)
          return leaf(node.negate ? 'any character, including line breaks' : 'no character can match this')
        if (node.elements.length === 1 && !node.negate)
          return phraseOf(node.elements[0]!)
        return {
          text: [
            node.negate ? 'anything but one of these' : 'one of these',
          ],
          children: node.elements.map(stepOf),
        }

      case 'ExpressionCharacterClass':
        return setExpressionPhrase(node.expression, node.negate)

      case 'ClassIntersection':
      case 'ClassSubtraction':
        return setExpressionPhrase(node, false)

      case 'ClassStringDisjunction':
        return {
          text: ['one of these strings'],
          children: node.alternatives.map(stepOf),
        }

      case 'StringAlternative':
        return leaf(stringAlternativeWords(node))
    }
  }

  function setExpressionPhrase(node: AST.ClassIntersection | AST.ClassSubtraction, negate: boolean): Phrase {
    const words = node.type === 'ClassIntersection'
      ? 'a match in both of these'
      : 'a match in the first of these but not the second'
    return {
      text: [
        negate
          ? `anything but ${words}`
          : words,
      ],
      children: [
        stepOf(node.left),
        stepOf(node.right),
      ],
    }
  }

  function characterSetWords(node: AST.CharacterSet): string {
    switch (node.kind) {
      case 'any':
        return parsed.flagsAt(node).dotAll
          ? 'any character, including line breaks'
          : 'any character except a line break'
      case 'digit':
        return node.negate ? 'anything but a digit' : 'a digit'
      case 'space':
        return node.negate ? 'anything but a whitespace character' : 'a whitespace character'
      case 'word':
        return node.negate ? 'anything but a word character' : 'a word character'
      case 'property':
        return describeProperty(node)
    }
  }

  function stringAlternativeWords(node: AST.StringAlternative): string {
    if (node.elements.length === 0)
      return 'nothing'
    return literalWords(node.elements) + caseSuffix(node.elements)
  }

  function sequencePhrase(alternatives: readonly AST.Alternative[]): Phrase {
    if (alternatives.length > 1) {
      return {
        text: ['one of these'],
        children: alternativeSteps(alternatives),
      }
    }
    return alternativePhrase(alternatives[0]!)
  }

  function alternativePhrase(alternative: AST.Alternative): Phrase {
    const parts = partsOf(alternative.elements)
    if (parts.length === 0)
      return leaf('nothing')
    const text: StepText[] = []
    const children: Step[] = []
    parts.forEach((part, index) => {
      if (index > 0)
        text.push(' then ')
      text.push(...part.text)
      children.push(...part.step.children)
    })
    return { text, children }
  }

  function partsOf(elements: readonly AST.Element[]): Part[] {
    const parts: Part[] = []
    let run: AST.Character[] = []
    const flush = () => {
      if (run.length > 0)
        parts.push(characterRunPart(run))
      run = []
    }
    for (const element of elements) {
      if (element.type === 'Character' && isPlainCharacter(element.value)) {
        run.push(element)
        continue
      }
      flush()
      const phrase = phraseOf(element)
      parts.push({
        text: inlineText(element, phrase),
        step: stepFrom(element, phrase),
      })
    }
    flush()
    return parts
  }

  function characterRunPart(run: AST.Character[]): Part {
    const first = run[0]!
    const text: StepText[] = [literalWords(run) + caseSuffix(run)]
    return {
      text,
      step: {
        node: idOf(first),
        start: first.start,
        end: run[run.length - 1]!.end,
        text,
        children: [],
      },
    }
  }

  function stepsOfAlternative(alternative: AST.Alternative): Step[] {
    const steps = partsOf(alternative.elements).map(part => part.step)
    return steps.length > 0
      ? steps
      : [
          nothingStep(alternative),
        ]
  }

  function alternativeSteps(alternatives: readonly AST.Alternative[]): Step[] {
    if (alternatives.length === 1)
      return stepsOfAlternative(alternatives[0]!)
    if (alternatives.every(alternative => alternative.elements.length <= 1))
      return alternatives.map(alternative => stepsOfAlternative(alternative)[0]!)
    return alternatives.map(alternative => alternative.elements.length === 1
      ? stepsOfAlternative(alternative)[0]!
      : alternativeStep(alternative))
  }

  function alternativeStep(alternative: AST.Alternative): Step {
    const phrase = alternativePhrase(alternative)
    return {
      node: idOf(alternative),
      start: alternative.start,
      end: alternative.end,
      text: phrase.text,
      children: phrase.children,
    }
  }

  function topLevelSteps(): Step[] {
    const { pattern } = parsed
    if (pattern.alternatives.length === 1)
      return alternativeSteps(pattern.alternatives)
    return [
      {
        node: idOf(pattern),
        start: pattern.start,
        end: pattern.end,
        text: ['one of these'],
        children: alternativeSteps(pattern.alternatives),
      },
    ]
  }

  const steps: Step[] = parsed.source === ''
    ? [
        {
          node: idOf(parsed.pattern),
          start: 0,
          end: 0,
          text: ['an empty pattern'],
          children: [],
        },
      ]
    : topLevelSteps()

  return {
    steps,
    flags: flagsLine(parsed.flags),
  }
}

function literalWords(characters: readonly AST.Character[]): string {
  if (characters.length === 1)
    return describeCharacter(characters[0]!.value)
  return `the text "${characters.map(character => String.fromCodePoint(character.value)).join('')}"`
}

function plainWords(value: number): string {
  return isPlainCharacter(value)
    ? String.fromCodePoint(value)
    : describeCharacter(value)
}

function choiceWords(alternatives: readonly AST.Alternative[]): string {
  return alternatives.length > 1
    ? ', one of these'
    : ''
}

function isLookaround(node: AST.Assertion): node is AST.LookaroundAssertion {
  return node.kind === 'lookahead' || node.kind === 'lookbehind'
}

function quantifierWords({ min, max, greedy }: AST.Quantifier): string {
  let words: string
  if (min === 0 && max === 0)
    words = ', never'
  else if (min === 1 && max === 1)
    words = ', exactly once'
  else if (min === max)
    words = `, exactly ${min} times`
  else if (min === 0 && max === 1)
    words = ', optionally'
  else if (min === 0 && max === Infinity)
    words = ', any number of times'
  else if (min === 1 && max === Infinity)
    words = ', one or more times'
  else if (min === 0)
    words = `, up to ${max} times`
  else if (max === Infinity)
    words = `, ${min} or more times`
  else
    words = `, between ${min} and ${max} times`
  if (!greedy)
    return `${words}, as few as possible`
  return words
}
