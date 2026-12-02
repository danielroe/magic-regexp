import { readFileSync } from 'node:fs'

import { parse } from 'acorn'
import { describe, test } from 'vitest'

import { MagicRegExpTransformPlugin } from '../src/transform'

describe(`transformer: magic-regexp`, () => {
  const couldTransform = [
    `import { createRegExp, exactly, anyOf } from 'magic-regexp'`,
    'const re1 = createRegExp(exactly(\'bar\').notBefore(\'foo\'))',
  ]

  test('transform', async ({ bench }) => {
    await bench.compare(
      bench('ignores non-JS files', () => {
        transform(couldTransform, 'test.css')
      }),
      bench('transforms vue script blocks', () => {
        transform(couldTransform, 'test.vue?type=script')
        transform(couldTransform, 'test.vue')
        transform(couldTransform, 'test.vue?type=template')
      }),
      bench(`ignores code without imports from magic-regexp`, () => {
        transform(couldTransform[1])
        transform([`// magic-regexp`, couldTransform[1]])
      }),
      bench('preserves context for dynamic regexps', () => {
        transform([
          `import { createRegExp } from 'magic-regexp'`,
          `console.log(createRegExp(anyOf(keys)))`,
        ])
      }),
      bench('statically replaces regexps where possible', () => {
        transform([
          'import { something } from \'other-module\'',
          `import { createRegExp, exactly, anyOf } from 'magic-regexp'`,
          '//', // this lets us tree-shake the import for use in our test-suite
          'const re1 = createRegExp(exactly(\'bar\').notBefore(\'foo\'))',
          'const re2 = createRegExp(anyOf(exactly(\'bar\'), \'foo\'))',
          'const re3 = createRegExp(\'/foo/bar\')',
          // This line will be double-escaped in the snapshot
          're3.test(\'/foo/bar\')',
        ])
      }),
      bench('respects how users import library', () => {
        transform([
          `import { createRegExp as cRE } from 'magic-regexp'`,
          `import { exactly as ext, createRegExp } from 'magic-regexp'`,
          `import * as magicRE from 'magic-regexp'`,
          'const re1 = cRE(ext(\'bar\').notBefore(\'foo\'))',
          'const re2 = magicRE.createRegExp(magicRE.anyOf(\'bar\', \'foo\'))',
          'const re3 = createRegExp(\'test/value\')',
        ])
      }),
    )
  })
})

describe(`transformer: a project that imports magic-regexp in a few files`, () => {
  const plugin = MagicRegExpTransformPlugin.vite() as any
  const context = {
    parse: (code: string) => parse(code, { ecmaVersion: 2022, sourceType: 'module' }),
  }
  const fixture = (name: string) => readFileSync(new URL(`./fixtures/bench/${name}`, import.meta.url), 'utf8')
  const run = (code: string, id: string) => plugin.transform.handler.call(context, code, id)?.code

  // the bundler applies the plugin's `code` filter before the handler runs, so a module
  // without that text costs only the filter and the include check
  const codeFilter: string = plugin.transform.filter.code
  const reachesHandler = (code: string, id: string) => plugin.transformInclude(id) && code.includes(codeFilter)

  const withoutImport = fixture('large-no-import.js')
  const mentionedOnly = fixture('large-unused-mention.js')
  const examples = fixture('five-examples.js')
  const many = fixture('many-reg-exps.js')
  const script = fixture('vue-script-block.js')

  test('skips the files a project never transforms', async ({ bench }) => {
    await bench.compare(
      bench('skips a large module that never mentions magic-regexp', () => {
        if (reachesHandler(withoutImport, 'src/lib/format.js'))
          run(withoutImport, 'src/lib/format.js')
      }),
      bench('parses a large module that only mentions magic-regexp in a string', () => {
        run(mentionedOnly, 'src/lib/format.js')
      }),
    )
  })

  test('transforms the files that do import it', async ({ bench }) => {
    await bench.compare(
      bench('transforms the five examples/ patterns', () => {
        run(examples, 'app/utils/patterns.js')
      }),
      bench('transforms fifty createRegExp calls', () => {
        run(many, 'app/utils/patterns.js')
      }),
      bench('transforms a Vue SFC script block', () => {
        run(script, 'app/components/ProductList.vue?type=script')
      }),
    )
  })
})

function transform(code: string | string[], id = 'some-id.js') {
  const plugin = MagicRegExpTransformPlugin.vite() as any
  return plugin.transform.handler.call(
    {
      parse: (code: string) => parse(code, { ecmaVersion: 2022, sourceType: 'module' }),
    },
    Array.isArray(code)
      ? code.join('\n')
      : code,
    id,
  )?.code
}
