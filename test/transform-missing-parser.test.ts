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

describe('transformer: missing parser', () => {
  const code = [
    `import { createRegExp, exactly } from 'magic-regexp'`,
    `const re: RegExp = createRegExp(exactly('bar'))`,
  ].join('\n')

  it('tells you to install @babel/parser when it cannot be loaded', () => {
    const plugin = MagicRegExpTransformPlugin.vite() as any
    expect(() => plugin.transform.handler.call({}, code, 'file.ts')).toThrow('Install it as a dev dependency')
  })

  it('surfaces the host parser error when it cannot be loaded', () => {
    const plugin = MagicRegExpTransformPlugin.vite() as any
    const context = {
      parse() {
        throw new SyntaxError('Unexpected token (2:6)')
      },
    }

    expect(() => plugin.transform.handler.call(context, code, 'file.ts')).toThrow(SyntaxError)
    expect(() => plugin.transform.handler.call(context, code, 'file.ts')).toThrow('Unexpected token')
  })
})
