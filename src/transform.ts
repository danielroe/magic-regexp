import type { ParserPlugin } from '@babel/parser'
import type { Node, Program } from 'estree'
import type { Context } from 'node:vm'

import { createRequire } from 'node:module'
import { createContext, runInContext } from 'node:vm'
import * as magicRegExp from 'magic-regexp'
import MagicString from 'magic-string'
import { createUnplugin } from 'unplugin'

// Parsers like acorn add positional info not present in the estree spec
type NodeWithPosition = Node & { start: number, end: number }

function walkAST(node: Node, enter: (node: Node) => void) {
  enter(node)
  const record = node as unknown as Record<string, unknown>
  for (const key of Object.keys(record)) {
    const value = record[key]
    if (value && typeof value === 'object') {
      if (Array.isArray(value)) {
        for (const child of value) {
          if (child && typeof child.type === 'string')
            walkAST(child as Node, enter)
        }
      }
      else if ('type' in value && typeof value.type === 'string') {
        walkAST(value as Node, enter)
      }
    }
  }
}

const MAGIC_REGEXP_SPECIFIERS = new Set(['magic-regexp', 'magic-regexp/further-magic'])

type ParserLang = 'js' | 'jsx' | 'ts' | 'tsx'

function getParserLang(id: string): ParserLang {
  const pathname = id.split('?')[0]!
  if (pathname.endsWith('.tsx'))
    return 'tsx'
  if (pathname.endsWith('.jsx'))
    return 'jsx'
  if (/\.(?:[cm]?ts|vue)$/.test(pathname))
    return 'ts'
  return 'js'
}

function getSourceType(id: string): 'module' | 'commonjs' {
  if (/\.cjs$/.test(id.split('?')[0]!))
    return 'commonjs'
  return 'module'
}

type DecoratorSyntax = 'legacy' | 'standard'

// babel's typings for the decorators plugin omit its version option
const STANDARD_DECORATORS = [
  'decorators',
  { version: '2023-11' },
] as unknown as ParserPlugin

// babel refuses `export @dec class` in legacy mode, and rejects enabling both grammars at once
const DECORATOR_PLUGINS: Record<DecoratorSyntax, ParserPlugin[]> = {
  legacy: ['decorators-legacy', 'decoratorAutoAccessors'],
  standard: [STANDARD_DECORATORS, 'decoratorAutoAccessors'],
}

// parse to ESTree, so babel yields the same node types a host parser produces
function babelPlugins(lang: ParserLang, decorators: DecoratorSyntax): ParserPlugin[] {
  const plugins: ParserPlugin[] = ['estree', ...DECORATOR_PLUGINS[decorators]]

  if (lang === 'ts' || lang === 'tsx')
    plugins.push('typescript')
  if (lang === 'jsx' || lang === 'tsx')
    plugins.push('jsx')

  return plugins
}

type HostParse = (code: string, options?: unknown) => unknown

interface HostContext {
  parse?: HostParse
}

interface HostParseResult {
  ast?: Program
  error?: unknown
}

function parseWithHost(context: HostContext, code: string, lang: ParserLang): HostParseResult {
  if (!context.parse)
    return {}

  try {
    const ast = context.parse(code, { lang }) as Program
    return { ast }
  }
  catch (error) {
    return { error }
  }
}

const MISSING_PARSER_HINT = 'magic-regexp needs @babel/parser to parse this module, because the bundler provides no parser. Install it as a dev dependency, for example with `pnpm add -D @babel/parser@7`.'

function loadBabel(hostError?: unknown): typeof import('@babel/parser') {
  try {
    return createRequire(import.meta.url)('@babel/parser') as typeof import('@babel/parser')
  }
  catch (cause) {
    // the host error is kept in the message, as it can be the user's own syntax error
    if (hostError instanceof Error)
      throw new Error(`${MISSING_PARSER_HINT}\n\n${hostError.message}`, { cause: hostError })

    throw new Error(MISSING_PARSER_HINT, { cause })
  }
}

function parseWithBabel(code: string, id: string, hostError?: unknown): Program {
  const { parse } = loadBabel(hostError)
  const lang = getParserLang(id)
  const sourceType = getSourceType(id)

  try {
    return parse(code, {
      sourceType,
      plugins: babelPlugins(lang, 'legacy'),
    }).program as unknown as Program
  }
  catch {
    return parse(code, {
      sourceType,
      plugins: babelPlugins(lang, 'standard'),
    }).program as unknown as Program
  }
}

function transformProgram(code: string, id: string, ast: Program) {
  const contextMap: Context = { ...magicRegExp }
  const wrapperNames: string[] = []
  let namespace: string
  let hasRelevantImport = false

  walkAST(ast, (node) => {
    if (node.type !== 'ImportDeclaration')
      return

    if (typeof node.source.value !== 'string' || !MAGIC_REGEXP_SPECIFIERS.has(node.source.value))
      return

    hasRelevantImport = true

    for (const spec of node.specifiers) {
      if (spec.type === 'ImportNamespaceSpecifier') {
        namespace = spec.local.name
        contextMap[spec.local.name] = magicRegExp
      }
      else if (spec.type === 'ImportSpecifier') {
        const importedName = spec.imported.type === 'Identifier'
          ? spec.imported.name
          : String(spec.imported.value)
        if (importedName in magicRegExp)
          contextMap[spec.local.name] = magicRegExp[importedName as keyof typeof magicRegExp]
        if (importedName === 'createRegExp')
          wrapperNames.push(spec.local.name)
      }
    }
  })

  if (!hasRelevantImport)
    return

  const context = createContext(contextMap)

  const s = new MagicString(code)

  walkAST(ast, (node) => {
    if (node.type !== 'CallExpression')
      return

    const { callee } = node
    const isDirectCall = callee.type === 'Identifier'
      && wrapperNames.includes(callee.name)

    let isNamespacedCall = false
    if (callee.type === 'MemberExpression') {
      const { object, property } = callee
      isNamespacedCall = object.type === 'Identifier'
        && object.name === namespace
        && property.type === 'Identifier'
        && property.name === 'createRegExp'
    }

    if (!isDirectCall && !isNamespacedCall)
      return

    const { start, end } = node as NodeWithPosition

    try {
      const value = runInContext(code.slice(start, end), context)
      s.overwrite(start, end, value.toString())
    }
    catch {
      // We silently ignore any code that relies on external context
      // as it can use runtime `magic-regexp` support
    }
  })

  if (s.hasChanged()) {
    return {
      code: s.toString(),
      map: s.generateMap({ includeContent: true, source: id }),
    }
  }
}

export const MagicRegExpTransformPlugin = createUnplugin(() => {
  return {
    name: 'MagicRegExpTransformPlugin',
    enforce: 'post',
    transformInclude(id) {
      const queryIndex = id.indexOf('?')
      const isFound = queryIndex >= 0
      const pathname = isFound
        ? id.slice(0, queryIndex)
        : id
      const search = isFound
        ? id.slice(queryIndex)
        : ''
      const type = isFound
        ? new URLSearchParams(search).get('type')
        : null

      // vue files
      if (pathname.endsWith('.vue') && (!search || type === 'script'))
        return true

      // js files
      if (/\.[cm]?[jt]sx?$/.test(pathname))
        return true

      return false
    },
    transform: {
      filter: {
        code: 'magic-regexp',
      },
      handler(code, id) {
        const lang = getParserLang(id)
        const { ast, error } = parseWithHost(this, code, lang)
        if (ast)
          return transformProgram(code, id, ast)

        return transformProgram(code, id, parseWithBabel(code, id, error))
      },
    },
  }
})
