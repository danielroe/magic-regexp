import { parse } from 'acorn'
import { describe, expect, it } from 'vitest'
import { MagicRegExpTransformPlugin } from '../src/transform'

describe('transformer: coverage', () => {
  const code = `
    import { createRegExp, exactly } from 'magic-regexp'
    const re = createRegExp(exactly('foo'))
  `

  it('supports various JS/TS extensions', () => {
    // Standard JS/TS
    expect(transform(code, 'file.js')).toBeDefined()
    expect(transform(code, 'file.ts')).toBeDefined()

    // JSX/TSX
    expect(transform(code, 'component.jsx')).toBeDefined()
    expect(transform(code, 'component.tsx')).toBeDefined()

    // Modules
    expect(transform(code, 'module.mjs')).toBeDefined()
    expect(transform(code, 'common.cjs')).toBeDefined()
  })

  it('supports files with query parameters', () => {
    expect(transform(code, 'file.js?v=123')).toBeDefined()
    expect(transform(code, 'file.ts?type=script')).toBeDefined()
  })

  it('ignores non-script assets', () => {
    expect(transform(code, 'image.png')).toBeUndefined()
    expect(transform(code, 'data.json')).toBeUndefined()
    expect(transform(code, 'styles.scss')).toBeUndefined()
  })

  it('ignores files without magic-regexp imports', () => {
    const noImportCode = `const a = 1;`
    expect(transform(noImportCode, 'file.js')).toBeUndefined()
  })

  it('ignores array holes', () => {
    const code = `
      import { createRegExp, exactly } from 'magic-regexp'
      const sparse = [1, , 3]
      const re = createRegExp(exactly('foo'))
    `
    const result = transform(code, 'file.js')
    expect(result).toContain('const sparse = [1, , 3]')
    expect(result).toContain('const re = /foo/')
  })

  it('ignores non-node object properties', () => {
    const code = `
      import { createRegExp, exactly } from 'magic-regexp'
      const pattern = /foo/g
      const re = createRegExp(exactly('foo'))
    `
    const result = transform(code, 'file.js')
    expect(result).toContain('const pattern = /foo/g')
    expect(result).toContain('const re = /foo/')
  })

  it('does not resolve calls through a default import', () => {
    const code = `
      import magicRE from 'magic-regexp'
      import { createRegExp, exactly } from 'magic-regexp'
      const re = createRegExp(exactly('foo'))
      const other = magicRE.createRegExp(exactly('bar'))
    `
    const result = transform(code, 'file.js')
    expect(result).toContain('const re = /foo/')
    expect(result).toContain('const other = magicRE.createRegExp(exactly(\'bar\'))')
  })

  it('resolves calls to imports with a string-literal name', () => {
    const code = `
      import { 'createRegExp' as create, exactly } from 'magic-regexp'
      const re = create(exactly('foo'))
    `
    expect(transform(code, 'file.js')).toContain('const re = /foo/')
  })

  it('handles mixed imports correctly', () => {
    // Test case where createRegExp is imported but not used, or used with other variables
    const mixedCode = `
      import { createRegExp } from 'magic-regexp'
      const a = 1
      // Should not transform if not called
    `
    // It should define the context but since there are no calls, it might return undefined or code unmodified
    // The current implementation returns undefined if s.hasChanged() is false
    expect(transform(mixedCode, 'file.js')).toBeUndefined()
  })
})

// Helper function mimicked from transform.test.ts
function transform(code: string, id = 'file.js') {
  const plugin = MagicRegExpTransformPlugin.vite() as any
  return plugin.transform.handler.call(
    {
      parse: (code: string) => parse(code, { ecmaVersion: 2022, sourceType: 'module' }),
    },
    code,
    id,
  )?.code
}
