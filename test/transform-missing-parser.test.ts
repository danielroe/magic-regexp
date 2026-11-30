import { describe, expect, it, vi } from 'vitest'

import { MagicRegExpTransformPlugin } from '../src/transform'

vi.mock('node:module', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:module')>()
  return {
    ...actual,
    createRequire: (...args: Parameters<typeof actual.createRequire>) => {
      const require = actual.createRequire(...args)
      return (id: string) => {
        if (id === '@babel/parser')
          throw Object.assign(new Error(`Cannot find module '${id}'`), { code: 'MODULE_NOT_FOUND' })
        return require(id)
      }
    },
  }
})

const code = [
  `import { createRegExp, exactly } from 'magic-regexp'`,
  `const re: RegExp = createRegExp(exactly('bar'))`,
].join('\n')

const unpluginStub = {
  parse() {
    throw new Error('Parse implementation is not set. Please call setParseImpl first.')
  },
}

const syntaxError = {
  parse() {
    throw new SyntaxError('Unexpected token (2:6)')
  },
}

describe('transformer: missing parser', () => {
  it('tells you to install @babel/parser when it cannot be loaded', () => {
    expect(() => transform(code, {})).toThrow('Install it as a dev dependency')
  })

  it('keeps the parser stub from the adapter next to the install hint', () => {
    expect(() => transform(code, unpluginStub)).toThrow('Install it as a dev dependency')
    expect(() => transform(code, unpluginStub)).toThrow('Parse implementation is not set')
  })

  it('keeps the parser error for the code next to the install hint', () => {
    expect(() => transform(code, syntaxError)).toThrow('Install it as a dev dependency')
    expect(() => transform(code, syntaxError)).toThrow('Unexpected token')
  })
})

function transform(input: string, context: object) {
  const plugin = MagicRegExpTransformPlugin.vite() as any
  return plugin.transform.handler.call(context, input, 'file.ts')
}
