import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'acorn'
import { build } from 'esbuild'
import { parseAst } from 'vite'
import { describe, expect, it, vi } from 'vitest'

import { MagicRegExpTransformPlugin } from '../src/transform'

const throwingParse = {
  parse() {
    throw new Error('Parse implementation is not set. Please call setParseImpl first.')
  },
}

const missingParse = {}

const jsFixture = [
  `import { 'createRegExp' as create, exactly } from 'magic-regexp'`,
  `const re = create(exactly('foo'))`,
].join('\n')

const tsFixture = [
  `import type { Options } from 'other-module'`,
  `import { createRegExp, exactly } from 'magic-regexp'`,
  `import * as magicRE from 'magic-regexp/further-magic'`,
  `const options = { value: 'bar' } satisfies Options<string>`,
  `const first = <T,>(values: T[]): T | undefined => values[0]`,
  `export const value = first([options.value])`,
  `const re1: RegExp = createRegExp(exactly('bar'))`,
  `const re2: RegExp = magicRE.createRegExp(magicRE.exactly('baz'))`,
  `@sealed class Decorated {`,
  `  constructor(@inject() readonly value: string) {}`,
  `  accessor count = 0`,
  `}`,
].join('\n')

const tsxFixture = [
  `import { createRegExp, exactly } from 'magic-regexp'`,
  `const re = createRegExp(exactly('qux'))`,
  `const id: string = re.source`,
  `const element = <div id={id} />`,
].join('\n')

const jsxFixture = [
  `import { createRegExp, exactly } from 'magic-regexp'`,
  `const re = createRegExp(exactly('quux'))`,
  `const element = <div id={re.source} />`,
].join('\n')

const standardDecoratorFixture = [
  `import { createRegExp, exactly } from 'magic-regexp'`,
  `export @sealed class Example {}`,
  `const re = createRegExp(exactly('corge'))`,
].join('\n')

const fixtures: [id: string, code: string, expected: string[]][] = [
  [
    'file.js',
    jsFixture,
    ['const re = /foo/'],
  ],
  [
    'file.ts',
    tsFixture,
    ['const re1: RegExp = /bar/', 'const re2: RegExp = /baz/'],
  ],
  [
    'component.jsx',
    jsxFixture,
    ['const re = /quux/'],
  ],
  [
    'component.tsx',
    tsxFixture,
    ['const re = /qux/'],
  ],
  [
    'standard-decorators.ts',
    standardDecoratorFixture,
    ['const re = /corge/'],
  ],
]

describe('transformer: babel fallback', () => {
  for (const [host, context] of Object.entries({ 'a parse that throws': throwingParse, 'no parse': missingParse })) {
    describe(host, () => {
      for (const [id, code, expected] of fixtures) {
        it(`transforms ${id}`, () => {
          const result = transform(code, id, context)
          for (const literal of expected)
            expect(result).toContain(literal)
        })
      }
    })
  }

  it('matches the output of a host parser for javascript', () => {
    const hostParse = vi.fn((code: string) => parse(code, { ecmaVersion: 2022, sourceType: 'module' }))
    expect(transform(jsFixture, 'file.js', missingParse)).toBe(transform(jsFixture, 'file.js', { parse: hostParse }))
    expect(hostParse).toHaveBeenCalledWith(jsFixture, { lang: 'js' })
    expect(hostParse).toHaveReturned()
  })

  it('matches the output of a host parser for typescript', () => {
    const hostParse = vi.fn((code: string, options: Parameters<typeof parseAst>[1]) => parseAst(code, options))
    expect(transform(tsFixture, 'file.ts', throwingParse)).toBe(transform(tsFixture, 'file.ts', { parse: hostParse }))
    expect(hostParse).toHaveBeenCalledWith(tsFixture, { lang: 'ts' })
    expect(hostParse).toHaveReturned()
  })

  it('uses the AST a host parser returns', () => {
    const hostParse = vi.fn(() => ({ type: 'Program', body: [] }))
    expect(transform(jsFixture, 'file.js', { parse: hostParse })).toBeUndefined()
    expect(transform(jsFixture, 'file.js', missingParse)).toContain('const re = /foo/')
    expect(hostParse).toHaveBeenCalledWith(jsFixture, { lang: 'js' })
  })

  it('calls the host parser as a method of the transform context', () => {
    const contexts: unknown[] = []
    const context = {
      marker: 'context',
      parse(this: unknown) {
        contexts.push(this)
        return { type: 'Program', body: [] }
      },
    }

    expect(transform(jsFixture, 'file.js', context)).toBeUndefined()
    expect(contexts).toEqual([context])
  })

  it('throws on syntax errors', () => {
    const code = [
      `import { createRegExp } from 'magic-regexp'`,
      `const = createRegExp('foo')`,
    ].join('\n')

    expect(() => transform(code, 'file.js', missingParse)).toThrow(/Unexpected token/)
  })

  it('parses commonjs files with a top-level return', () => {
    const code = [
      `const { createRegExp, exactly } = require('magic-regexp')`,
      `if (typeof window !== 'undefined') return`,
      `module.exports = { re: createRegExp(exactly('bar')) }`,
    ].join('\n')

    expect(transform(code, 'file.cjs', missingParse)).toBeUndefined()
  })

  it('runs under the esbuild adapter', async () => {
    const result = await buildFixture([
      `import { createRegExp, exactly } from 'magic-regexp'`,
      `const re: RegExp = createRegExp(exactly('bar'))`,
      `export const source = re.source`,
    ].join('\n'))

    expect(result.outputFiles[0].text).toContain('= /bar/')
    expect(result.outputFiles[0].text).not.toContain('createRegExp(')
  })

  it('fails the esbuild build on syntax errors', async () => {
    await expect(buildFixture([
      `import { createRegExp } from 'magic-regexp'`,
      `const = createRegExp('foo')`,
    ].join('\n'))).rejects.toThrow(/Unexpected token/)
  })
})

function transform(code: string, id: string, context: object) {
  const plugin = MagicRegExpTransformPlugin.vite() as any
  return plugin.transform.handler.call(context, code, id)?.code as string | undefined
}

async function buildFixture(contents: string) {
  const dir = await mkdtemp(join(tmpdir(), 'magic-regexp-esbuild-'))
  try {
    const entry = join(dir, 'entry.ts')
    await writeFile(entry, contents)
    return await build({
      entryPoints: [entry],
      bundle: true,
      format: 'esm',
      write: false,
      logLevel: 'silent',
      external: ['magic-regexp'],
      plugins: [
        MagicRegExpTransformPlugin.esbuild(),
      ],
    })
  }
  finally {
    await rm(dir, { recursive: true, force: true })
  }
}
