import type { Char, ClassRange, Expression } from 'regexp-tree/ast'
import regexpTree from 'regexp-tree'

function build(node: Expression | null): string {
  if (node === null)
    return ''

  switch (node.type) {
    case 'CharacterClass': {
      const exprs = combineContinuousSimpleChars(node.expressions)

      // TODO: hard coded cases, need to be improved for multi char class
      if (exprs.length === 1) {
        const first = exprs[0]
        if (typeof first === 'string') {
          return node.negative
            ? `charNotIn(${first})`
            : `charIn(${first})`
        }
        else if (first.type === 'Char' && first.kind === 'meta' && node.negative) {
          if (first.value === '\\t')
            return `not.tab`
          if (first.value === '\\n')
            return `not.linefeed`
          if (first.value === '\\r')
            return `not.carriageReturn`
        }
        else {
          const range = normalizeClassRange(first)
          if (range === 'A-Z') {
            return node.negative
              ? `not.letter.uppercase`
              : `letter.uppercase`
          }
          else if (range === 'a-z') {
            return node.negative
              ? `not.letter.lowercase`
              : `letter.lowercase`
          }
        }
      }
      else if (exprs.length === 2) {
        if (typeof exprs[0] !== 'string' && typeof exprs[1] !== 'string') {
          const range1 = normalizeClassRange(exprs[0])
          const range2 = normalizeClassRange(exprs[1])
          if ((range1 === 'A-Z' && range2 === 'a-z') || (range1 === 'a-z' && range2 === 'A-Z')) {
            return node.negative
              ? `not.letter`
              : `letter`
          }
        }
      }

      throw new Error('Unsupported for Complex charactor class')
    }

    case 'Disjunction': {
      // each argument of `or` is its own alternative, so a sequence has to be joined first
      const right = build(node.right)
      const alternative = isArgumentList(right)
        ? `exactly(${right})`
        : right || '\'\''
      return chain(build(node.left), `or(${alternative})`)
    }

    case 'Assertion':
      switch (node.kind) {
        case '\\b':
          return 'wordBoundary'

        case '\\B':
          return 'not.wordBoundary'

        case '^':
          return chain('', 'at.lineStart()')

        case '$':
          return chain('', 'at.lineEnd()')

        case 'Lookbehind':
          return chain('', `${node.negative ? 'notAfter' : 'after'}(${build(node.assertion)})`)

        case 'Lookahead':
          return chain('', `${node.negative ? 'notBefore' : 'before'}(${build(node.assertion)})`)

        /* v8 ignore next 2 */
        default:
          throw new TypeError(`Unknown Assertion kind: ${(node as any).kind}`)
      }
    case 'Char':
      if (node.kind === 'meta') {
        switch (node.value) {
          case '.':
            return 'char'

          case '\\w':
            return 'wordChar'
          case '\\d':
            return 'digit'
          case '\\s':
            return 'whitespace'
          case '\\t':
            return 'tab'
          case '\\n':
            return 'linefeed'
          case '\\r':
            return 'carriageReturn'

          case '\\W':
            return 'not.wordChar'
          case '\\D':
            return 'not.digit'
          case '\\S':
            return 'not.whitespace'

          case '\f':
          case '\v':
          default:
            throw new Error(`Unsupported Meta Char: ${node.value}`)
        }
      }
      else {
        const char = getChar(node)
        if (char === null)
          throw new Error(`Unknown Char: ${node.value}`)
        return `'${char}'`
      }

    case 'Repetition': {
      const quantifier = node.quantifier
      const expr = build(node.expression)

      // TODO: support lazy quantifier
      const lazy = !quantifier.greedy
      if (lazy)
        throw new Error('Unsupported for lazy quantifier')

      switch (quantifier.kind) {
        case '+':
          return `oneOrMore(${expr})`
        case '?':
          return `maybe(${expr})`
        case '*':
          return chain(expr, 'times.any()')
        case 'Range':
          // {1}
          if (quantifier.from === quantifier.to)
            return chain(expr, `times(${quantifier.from})`)

          // {1,}
          else if (!quantifier.to)
            return chain(expr, `times.atLeast(${quantifier.from})`)

          // {0,3}
          else if (quantifier.from === 0)
            return chain(expr, `times.atMost(${quantifier.to})`)

          // {1,3}
          return chain(expr, `times.between(${quantifier.from}, ${quantifier.to})`)

        /* v8 ignore next 2 */
        default:
          return '' as never
      }
    }

    case 'Alternative': {
      const alts = combineContinuousSimpleChars(node.expressions)
      const exprs: string[] = []

      for (let i = 0; i < alts.length; i++) {
        const alt = alts[i]

        if (typeof alt === 'string') {
          exprs.push(alt)
          continue
        }

        if (alt.type === 'Assertion') {
          switch (alt.kind) {
            case '^': {
              const next = alts[++i]
              if (next === undefined)
                throw new Error(`Unexpected assertion: ${JSON.stringify(alt)}`)
              exprs.push(chain(next, 'at.lineStart()'))
              continue
            }

            case '$': {
              const prev = exprs.pop()
              if (prev === undefined)
                throw new Error(`Unexpected assertion: ${JSON.stringify(alt)}`)
              exprs.push(chain(prev, 'at.lineEnd()'))
              continue
            }

            case 'Lookbehind': {
              const next = alts[++i]
              if (next === undefined)
                throw new Error(`Unexpected assertion: ${JSON.stringify(alt)}`)
              const helper = alt.negative ? 'notAfter' : 'after'
              exprs.push(chain(next, `${helper}(${build(alt.assertion)})`))
              continue
            }

            case 'Lookahead': {
              const prev = exprs.pop()
              if (prev === undefined)
                throw new Error(`Unexpected assertion: ${JSON.stringify(alt)}`)
              const helper = alt.negative ? 'notBefore' : 'before'
              exprs.push(chain(prev, `${helper}(${build(alt.assertion)})`))
              continue
            }
          }
        }

        // TODO: currenly not support backreference for cross group
        if (alt.type === 'Backreference') {
          if (alt.kind !== 'name')
            throw new Error(`Unsupport for number reference`)

          const ref = chain(`exactly(${exprs.join(', ')})`, `and.referenceTo('${alt.reference}')`)
          exprs.length = 0
          exprs.push(ref)
          continue
        }

        exprs.push(build(alt))
      }

      return exprs.join(', ')
    }
    case 'Group':
      if (node.capturing) {
        return chain(build(node.expression), node.name
          ? `as('${node.name}')`
          : 'grouped()')
      }
      else {
        return chain(build(node.expression))
      }

    /* v8 ignore next 2 */
    case 'Backreference':
      return chain('', `and.referenceTo('${node.reference}')`)
  }
}

function normalizeClassRange(node: Char | ClassRange): string | undefined {
  if (node.type === 'ClassRange')
    return `${node.from.value}-${node.to.value}`
}

function combineContinuousSimpleChars<T extends (Char | ClassRange) | Expression>(
  expressions: T[],
): (T | string)[] {
  let simpleChars = ''
  const exprs = expressions.reduce(
    (acc, expr) => {
      const char = expr.type === 'Char'
        ? getChar(expr)
        : null
      if (char !== null) {
        simpleChars += char
      }
      else {
        if (simpleChars) {
          acc.push(`'${simpleChars}'`)
          simpleChars = ''
        }
        acc.push(expr)
      }
      return acc
    },
    [] as Array<T | string>,
  )

  // Add the last accumulated string if it exists
  if (simpleChars)
    exprs.push(`'${simpleChars}'`)

  return exprs
}

function getChar(char: Char): string | null {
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

  switch (char.kind) {
    case 'simple':
      return escapeSimpleChar(char.value)

    case 'oct':
    case 'decimal':
    case 'hex':
    case 'unicode':
      if ('symbol' in char)
        return escapeSimpleChar((char as any).symbol)
  }

  return null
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

function chain(expr: Expression | string, helper?: string): string {
  const value = typeof expr === 'string'
    ? expr
    : build(expr)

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
        y: 'sticky',
      }[flag] || `'${flag}'`
    )
  })

  return `[${readableFlags.join(', ')}]`
}

export function convert(regex: RegExp, { argsOnly = false } = {}) {
  const ast = regexpTree.parse(regex)

  if (ast.type !== 'RegExp')
    throw new TypeError(`Unexpected RegExp AST: ${ast.type}`)

  const flags = buildFlags(ast.flags)
  const args = build(ast.body) + (flags
    ? `, ${flags}`
    : '')
  return argsOnly
    ? args
    : `createRegExp(${args})`
}
