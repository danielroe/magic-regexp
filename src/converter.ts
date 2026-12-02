import type { AST } from '@eslint-community/regexpp'
import { RegExpParser } from '@eslint-community/regexpp'

type Alternative = AST.Alternative
type Assertion = AST.Assertion
type Character = AST.Character
type CharacterClass = AST.CharacterClass
type CharacterClassElement = AST.CharacterClassElement
type CharacterSet = AST.CharacterSet
type ClassSetOperand = AST.ClassSetOperand
type Element = AST.Element
type Quantifier = AST.Quantifier
type UnicodeProperty = Extract<CharacterSet, { kind: 'property' }>

export type UnsupportedConstruct
  = | 'backreference-number'
    | 'complex-character-class'
    | 'meta-character-escape'
    | 'assertion-placement'

class UnsupportedConstructError extends Error {
  readonly construct: UnsupportedConstruct

  constructor(construct: UnsupportedConstruct, message: string) {
    super(message)
    this.construct = construct
  }
}

function unsupported(construct: UnsupportedConstruct, message: string): never {
  throw new UnsupportedConstructError(construct, message)
}

const parser = new RegExpParser({ ecmaVersion: 2025 })

const META_ESCAPES = new Set([
  '\\t',
  '\\n',
  '\\r',
  '\\f',
  '\\v',
  '\\b',
])

function isCharacter(node: CharacterClassElement | Element): node is Character {
  return node.type === 'Character'
}

function isMetaEscape(node: Character): boolean {
  return META_ESCAPES.has(node.raw) || node.raw.startsWith('\\c')
}

function escapeSimpleChar(char: string): string {
  // for generator only because we will output createRegExp('...')
  switch (char) {
    case '\'': return '\\\''
    case '\\': return '\\\\'
    case '\n': return '\\n'
    case '\r': return '\\r'
    case '\u2028': return '\\u2028'
    case '\u2029': return '\\u2029'
    default: {
      // a lone surrogate cannot be encoded as utf8, so it would not survive being written to a file
      if (char.length === 1 && char >= '\uD800' && char <= '\uDFFF')
        return `\\u${char.charCodeAt(0).toString(16)}`
      return char
    }
  }
}

function getSimpleChar(node: Character): string | null {
  if (isMetaEscape(node))
    return null
  return escapeSimpleChar(String.fromCodePoint(node.value))
}

function combineContinuousSimpleChars<T extends CharacterClassElement | Element>(
  expressions: T[],
): (string | T)[] {
  let simpleChars = ''
  const exprs: (string | T)[] = []

  for (const expr of expressions) {
    const char = isCharacter(expr)
      ? getSimpleChar(expr)
      : null
    if (char === null) {
      if (simpleChars) {
        exprs.push(`'${simpleChars}'`)
        simpleChars = ''
      }
      exprs.push(expr)
    }
    else {
      simpleChars += char
    }
  }

  if (simpleChars)
    exprs.push(`'${simpleChars}'`)

  return exprs
}

function normalizeClassRange(node: CharacterClassElement): string | undefined {
  if (node.type === 'CharacterClassRange')
    return `${node.min.raw}-${node.max.raw}`
}

function buildChar(node: Character): string {
  const char = getSimpleChar(node)
  if (char !== null)
    return `'${char}'`

  switch (node.raw) {
    case '\\t':
      return 'tab'

    case '\\n':
      return 'linefeed'

    case '\\r':
      return 'carriageReturn'
  }

  unsupported('meta-character-escape', `Unsupported Meta Char: ${node.raw}`)
}

function buildProperty(node: UnicodeProperty): string {
  const property = node.raw.includes('=')
    ? `unicodeProperty('${node.key}', '${node.value}')`
    : `unicodeProperty('${node.value ?? node.key}')`
  if (node.negate)
    return `not.${property}`
  return property
}

function buildCharacterSet(node: CharacterSet): string {
  switch (node.kind) {
    case 'any':
      return 'char'

    case 'digit':
      return node.negate ? 'not.digit' : 'digit'

    case 'space':
      return node.negate ? 'not.whitespace' : 'whitespace'

    case 'word':
      return node.negate ? 'not.wordChar' : 'wordChar'

    case 'property':
      return buildProperty(node)
  }
}

function buildClassMember(node: CharacterClassElement): string {
  switch (node.type) {
    case 'Character':
      switch (node.raw) {
        case '\\t':
          return 'tab'

        case '\\n':
          return 'linefeed'

        case '\\r':
          return 'carriageReturn'
      }

      return unsupported('complex-character-class', `Unsupported character class element: ${node.raw}`)

    case 'CharacterClassRange': {
      const from = getSimpleChar(node.min)
      const to = getSimpleChar(node.max)
      if (from === null || to === null)
        return unsupported('complex-character-class', `Unsupported character class element: ${node.raw}`)
      return `charIn.from('${from}', '${to}')`
    }

    case 'CharacterSet':
      return buildCharacterSet(node)

    case 'CharacterClass':
      return buildCharacterClass(node)

    case 'ExpressionCharacterClass':
      return buildSetExpression(node)

    case 'ClassStringDisjunction':
      return buildStringDisjunction(node)
  }
}

/** A class element as an argument of a helper, including a plain character as a string literal. */
function buildMemberArgument(node: ClassSetOperand): string {
  if (node.type === 'Character') {
    const char = getSimpleChar(node)
    if (char !== null)
      return `'${char}'`
  }
  return buildClassMember(node)
}

/** The arguments of `orString`: one string literal per alternative of a `\q{...}`. */
function disjunctionStrings(node: AST.ClassStringDisjunction): string[] {
  return node.alternatives.map(alternative => `'${alternative.elements
    .map(element => escapeSimpleChar(String.fromCodePoint(element.value)))
    .join('')}'`)
}

function buildStringDisjunction(node: AST.ClassStringDisjunction): string {
  return `charIn.orString(${disjunctionStrings(node).join(', ')})`
}

/** Whether an expression is a `charIn` result, the only kind the set operations chain onto. */
function isClassInput(expr: string): boolean {
  return expr.startsWith('charIn') || expr.startsWith('charNotIn')
}

function buildSetOperand(node: ClassSetOperand): string {
  if (node.type === 'ExpressionCharacterClass')
    return buildSetExpression(node)
  if (node.type === 'ClassStringDisjunction')
    return buildStringDisjunction(node)

  const member = buildMemberArgument(node)
  return isClassInput(member)
    ? member
    : `charIn(${member})`
}

function buildSetExpression(node: AST.ExpressionCharacterClass): string {
  const operands: ClassSetOperand[] = []
  const operators: ('andChar' | 'notChar')[] = []
  let current: AST.ClassIntersection | AST.ClassSubtraction | ClassSetOperand = node.expression

  while (current.type === 'ClassIntersection' || current.type === 'ClassSubtraction') {
    operators.unshift(current.type === 'ClassIntersection'
      ? 'andChar'
      : 'notChar')
    operands.unshift(current.right)
    current = current.left
  }

  let result = buildSetOperand(current)
  for (let index = 0; index < operators.length; index++)
    result += `.${operators[index]}(${buildMemberArgument(operands[index])})`

  return node.negate
    ? `charNotIn(${result})`
    : result
}

function matchesAnyCharacter(node: CharacterClass): boolean {
  if (node.negate)
    return node.elements.length === 0

  if (node.elements.length !== 2)
    return false

  const [first, second] = node.elements
  return first.type === 'CharacterSet'
    && second.type === 'CharacterSet'
    && first.kind !== 'property'
    && first.kind === second.kind
    && first.negate !== second.negate
}

function buildCharacterClass(node: CharacterClass): string {
  if (matchesAnyCharacter(node))
    return 'anyChar'

  const exprs = combineContinuousSimpleChars(node.elements)

  // TODO: hard coded cases, need to be improved for multi char class
  if (exprs.length === 1) {
    const first = exprs[0]
    if (typeof first === 'string') {
      return node.negate
        ? `charNotIn(${first})`
        : `charIn(${first})`
    }
    else if (isCharacter(first) && isMetaEscape(first) && node.negate) {
      if (first.raw === '\\t')
        return `not.tab`
      if (first.raw === '\\n')
        return `not.linefeed`
      if (first.raw === '\\r')
        return `not.carriageReturn`
    }
    else {
      const range = normalizeClassRange(first)
      if (range === 'A-Z') {
        return node.negate
          ? `not.letter.uppercase`
          : `letter.uppercase`
      }
      else if (range === 'a-z') {
        return node.negate
          ? `not.letter.lowercase`
          : `letter.lowercase`
      }
      else if (first.type === 'CharacterClassRange') {
        const min = getSimpleChar(first.min)
        const max = getSimpleChar(first.max)
        if (min !== null && max !== null) {
          return node.negate
            ? `charNotIn.from('${min}', '${max}')`
            : `charIn.from('${min}', '${max}')`
        }
      }
    }
  }
  else if (exprs.length === 2) {
    if (typeof exprs[0] !== 'string' && typeof exprs[1] !== 'string') {
      const range1 = normalizeClassRange(exprs[0])
      const range2 = normalizeClassRange(exprs[1])
      if ((range1 === 'A-Z' && range2 === 'a-z') || (range1 === 'a-z' && range2 === 'A-Z')) {
        return node.negate
          ? `not.letter`
          : `letter`
      }
    }
  }

  const members: string[] = []
  const strings: string[] = []
  for (const expr of exprs) {
    if (typeof expr === 'string')
      members.push(expr)
    else if (expr.type === 'ClassStringDisjunction')
      strings.push(...disjunctionStrings(expr))
    else
      members.push(buildClassMember(expr))
  }

  const helper = node.negate ? 'charNotIn' : 'charIn'
  const classInput = members.length
    ? `${helper}(${members.join(', ')})`
    : helper
  return strings.length
    ? `${classInput}.orString(${strings.join(', ')})`
    : classInput
}

function buildQuantifier(node: Quantifier): string {
  const expr = buildElement(node.element)
  const fewest = node.greedy ? '' : '.fewest'

  // an exact count has a single repetition count to choose from, so laziness changes nothing,
  // and `times` has no `fewest` form to express it with
  if (node.min === node.max)
    return chain(expr, `times(${node.min})`)

  // `raw` covers the quantified element too, so the quantifier text starts where the element ends
  switch (node.raw.slice(node.element.end - node.start)) {
    case '*':
    case '*?':
      return chain(expr, `times.any${fewest}()`)

    case '+':
    case '+?':
      return `oneOrMore${fewest}(${expr})`

    case '?':
    case '??':
      return `maybe${fewest}(${expr})`
  }

  const { min, max } = node

  // {1,}
  if (max === Infinity)
    return chain(expr, `times.atLeast${fewest}(${min})`)

  // {0,3}
  else if (min === 0)
    return chain(expr, `times.atMost${fewest}(${max})`)

  // {1,3}
  return chain(expr, `times.between${fewest}(${min}, ${max})`)
}

function buildAssertion(node: Assertion): string {
  switch (node.kind) {
    case 'start':
      return chain('', 'at.lineStart()')

    case 'end':
      return chain('', 'at.lineEnd()')

    case 'word':
      return node.negate ? 'not.wordBoundary' : 'wordBoundary'

    case 'lookbehind':
      return chain('', `${node.negate ? 'notAfter' : 'after'}(${buildAlternatives(node.alternatives)})`)

    case 'lookahead':
      return chain('', `${node.negate ? 'notBefore' : 'before'}(${buildAlternatives(node.alternatives)})`)
  }
}

function modifierArguments(raw: string): string {
  return [...'ims'].filter(flag => raw.includes(flag)).map(flag => `'${flag}'`).join(', ')
}

function buildGroup(node: AST.Group): string {
  let result = chain(buildAlternatives(node.alternatives))
  const { modifiers } = node
  if (modifiers === null)
    return result

  if (modifiers.add.raw)
    result = chain(result, `with(${modifierArguments(modifiers.add.raw)})`)
  if (modifiers.remove?.raw)
    result = chain(result, `without(${modifierArguments(modifiers.remove.raw)})`)
  return result
}

function buildElement(element: Element): string {
  switch (element.type) {
    case 'Assertion':
      return buildAssertion(element)

    case 'Backreference':
      if (typeof element.ref === 'number')
        unsupported('backreference-number', `Unsupport for number reference`)
      return chain('', `and.referenceTo('${element.ref}')`)

    case 'CapturingGroup':
      return chain(
        buildAlternatives(element.alternatives),
        element.name === null
          ? 'grouped()'
          : `as('${element.name}')`,
      )

    case 'Character':
      return buildChar(element)

    case 'CharacterClass':
      return buildCharacterClass(element)

    case 'CharacterSet':
      return buildCharacterSet(element)

    case 'ExpressionCharacterClass':
      return buildSetExpression(element)

    case 'Group':
      return buildGroup(element)

    case 'Quantifier':
      return buildQuantifier(element)
  }
}

function requiredNeighbour(neighbour: Element | string | undefined, assertion: Assertion): Element | string {
  if (neighbour === undefined)
    unsupported('assertion-placement', `Unsupported assertion placement: ${assertion.raw}`)
  return neighbour
}

function buildElements(elements: Element[]): string {
  const exprs = combineContinuousSimpleChars(elements)
  const built: string[] = []

  for (let i = 0; i < exprs.length; i++) {
    const expr = exprs[i]

    if (typeof expr === 'string') {
      built.push(expr)
      continue
    }

    if (expr.type === 'Assertion') {
      switch (expr.kind) {
        case 'start': {
          const next = requiredNeighbour(exprs[++i], expr)
          built.push(chain(next, 'at.lineStart()'))
          continue
        }

        case 'end': {
          const previous = requiredNeighbour(built.pop(), expr)
          built.push(chain(previous, 'at.lineEnd()'))
          continue
        }

        case 'lookbehind': {
          const next = requiredNeighbour(exprs[++i], expr)
          const helper = expr.negate ? 'notAfter' : 'after'
          built.push(chain(next, `${helper}(${buildAlternatives(expr.alternatives)})`))
          continue
        }

        case 'lookahead': {
          const previous = requiredNeighbour(built.pop(), expr)
          const helper = expr.negate ? 'notBefore' : 'before'
          built.push(chain(previous, `${helper}(${buildAlternatives(expr.alternatives)})`))
          continue
        }
      }
    }

    // TODO: currenly not support backreference for cross group
    if (expr.type === 'Backreference') {
      if (typeof expr.ref === 'number')
        unsupported('backreference-number', `Unsupport for number reference`)

      const ref = chain(`exactly(${built.join(', ')})`, `and.referenceTo('${expr.ref}')`)
      built.length = 0
      built.push(ref)
      continue
    }

    built.push(buildElement(expr))
  }

  return built.join(', ')
}

/**
 * Builds one alternative. Two or more elements become an argument list; a lone element is built on
 * its own, since the assertion handling in `buildElements` needs a neighbour to attach to.
 */
function buildSequence(alternative: Alternative): string {
  if (alternative.elements.length === 1)
    return buildElement(alternative.elements[0])

  return buildElements(alternative.elements)
}

function buildAlternatives(alternatives: Alternative[]): string {
  let result = buildSequence(alternatives[0])

  for (const alternative of alternatives.slice(1)) {
    // each argument of `or` is its own alternative, so a sequence has to be joined first
    const right = buildSequence(alternative)
    const alternativeSource = isArgumentList(right)
      ? `exactly(${right})`
      : right || '\'\''
    result = chain(result, `or(${alternativeSource})`)
  }

  return result
}

/** Whether `expr` is a list of arguments rather than a single chainable expression. */
function isArgumentList(expr: string) {
  let depth = 0
  let quoted = false
  for (let i = 0; i < expr.length; i++) {
    const char = expr[i]
    if (quoted) {
      if (char === '\\')
        i++
      else if (char === '\'')
        quoted = false
    }
    else if (char === '\'') {
      quoted = true
    }
    else if (char === '(' || char === '[' || char === '{') {
      depth++
    }
    else if (char === ')' || char === ']' || char === '}') {
      depth--
    }
    else if (char === ',' && depth === 0) {
      return true
    }
  }
  return false
}

function chain(expr: Element | string, helper?: string): string {
  const value = typeof expr === 'string'
    ? expr
    : buildElement(expr)

  let _expr = value
  if (value === '')
    _expr = 'exactly(\'\')'
  else if (helper && isArgumentList(value))
    _expr = `exactly(${value})`
  else if (value.startsWith('\'') && value.endsWith('\''))
    _expr = `exactly(${value})`

  return helper
    ? `${_expr}.${helper}`
    : _expr
}

function buildFlags(flags: string) {
  if (!flags)
    return ''

  const readableFlags = flags.split('').map((flag) => {
    return (
      {
        d: 'withIndices',
        i: 'caseInsensitive',
        g: 'global',
        m: 'multiline',
        s: 'dotAll',
        u: 'unicode',
        v: 'unicodeSets',
        y: 'sticky',
      }[flag] || `'${flag}'`
    )
  })

  return `[${readableFlags.join(', ')}]`
}

export function convert(regex: RegExp, { argsOnly = false } = {}) {
  const pattern = parser.parsePattern(regex.source, 0, regex.source.length, {
    unicode: regex.unicode,
    unicodeSets: regex.unicodeSets,
  })

  const flags = buildFlags(regex.flags)
  const args = buildAlternatives(pattern.alternatives) + (flags
    ? `, ${flags}`
    : '')
  return argsOnly
    ? args
    : `createRegExp(${args})`
}
