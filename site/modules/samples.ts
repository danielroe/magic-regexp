import type { MarkdownDocument } from 'comark'

import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, join } from 'node:path'
import { addTemplate, addTypeTemplate, defineNuxtModule } from 'nuxt/kit'
import { createParser } from './docs/parser.ts'

export interface Sample {
  name: string
  code: string
  /** The highlighted code, with type information on hover. */
  document: MarkdownDocument
  /** The module after the magic-regexp transform, as a bundler ships it. */
  compiled: string
  compiledDocument: MarkdownDocument
}

const require = createRequire(import.meta.url)

async function compile(code: string, file: string): Promise<string> {
  const { MagicRegExpTransformPlugin } = await import('magic-regexp/transform')
  const plugin = MagicRegExpTransformPlugin.raw({}, { framework: 'rollup', versions: {} }) as {
    transform: { handler: (this: object, code: string, id: string) => { code: string } | undefined }
  }
  return plugin.transform.handler.call({}, code, file)?.code ?? code
}

const fence = (code: string, info: string) => `\`\`\`${info}\n${code}\n\`\`\`\n`

/**
 * Compiles the front-page code samples in `samples/` against the workspace `magic-regexp` with twoslash, and exposes
 * them highlighted, with their compiled form, as `#build/samples.mjs`. A sample that does not compile fails the build.
 */
export default defineNuxtModule({
  meta: { name: 'site-samples' },
  async setup(_options, nuxt) {
    const dir = join(nuxt.options.rootDir, 'samples')
    const files = readdirSync(dir).filter(file => file.endsWith('.ts')).sort()
    const sources = new Map(files.map(file => [
      file,
      readFileSync(join(dir, file), 'utf8').trimEnd(),
    ]))

    const ts = require('typescript') as typeof import('typescript')
    const { parse, errors } = createParser({
      root: dir,
      compilerOptions: {
        strict: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        skipLibCheck: true,
        types: [],
      },
    })

    const samples: Record<string, Sample> = {}
    for (const [file, code] of sources) {
      const context = [...sources]
        .filter(([other]) => other !== file)
        .map(([other, source]) => `// @filename: ${other}\n${source}\n`)
        .join('')
      const compiled = (await compile(code, join(dir, file))).trimEnd()
      samples[basename(file, '.ts')] = {
        name: basename(file, '.ts'),
        code,
        document: await parse(fence(`${context}// @filename: ${file}\n// ---cut---\n${code}`, 'ts twoslash')),
        compiled,
        compiledDocument: await parse(fence(compiled, 'ts')),
      }
    }

    if (errors.length) {
      const message = `Front-page code samples do not compile against magic-regexp:\n${errors.join('\n')}`
      if (!nuxt.options.dev)
        throw new Error(message)
      console.warn(message)
    }

    addTemplate({
      filename: 'samples.mjs',
      getContents: () => `export const samples = ${JSON.stringify(samples)}\n`,
    })
    addTypeTemplate({
      filename: 'types/samples.d.ts',
      getContents: () => [
        `declare module '#build/samples.mjs' {`,
        `  export const samples: Record<string, import(${JSON.stringify(join(nuxt.options.rootDir, 'modules/samples.ts'))}).Sample>`,
        `}`,
        '',
      ].join('\n'),
    })
  },
})
