import type { ComarkPlugin } from 'comark'
import type { CompilerOptions } from 'typescript'

import shiki from '@comark/plugin-shiki/core'
import { transformerTwoslash } from '@shikijs/twoslash'
import { createMarkdownParser } from 'comark'
import { createCssVariablesTheme } from 'shiki/core'
import bash from 'shiki/langs/bash.mjs'
import javascript from 'shiki/langs/javascript.mjs'
import json from 'shiki/langs/json.mjs'
import typescript from 'shiki/langs/typescript.mjs'

export interface ParserOptions {
  /** Comark plugins that run before code blocks are highlighted. */
  plugins?: ComarkPlugin[]
  /** Directory that `twoslash` code blocks resolve imports and `node_modules` from. */
  root?: string
  compilerOptions?: CompilerOptions
}

const theme = createCssVariablesTheme({ name: 'site', variablePrefix: '--code-' })

/**
 * Creates a Comark parser for the site. Code blocks are highlighted with the `--code-*` custom properties, and
 * blocks tagged `twoslash` are compiled for type information on hover. Compiler errors a block does not declare
 * with `@errors` are collected in `errors` instead of being dropped, so callers can fail the build on them.
 */
export function createParser(options: ParserOptions = {}) {
  const errors: string[] = []
  const parse = createMarkdownParser({
    autoUnwrap: false,
    plugins: [
      ...options.plugins ?? [],
      shiki({
        themes: { light: theme },
        languages: [bash, javascript, json, typescript],
        transformers: [
          {
            name: 'site:wrapped',
            pre(node) {
              delete node.properties.tabindex
            },
          },
          transformerTwoslash({
            explicitTrigger: true,
            twoslashOptions: {
              vfsRoot: options.root,
              compilerOptions: options.compilerOptions,
            },
            onTwoslashError: (error) => {
              errors.push(error instanceof Error
                ? error.message
                : String(error))
            },
            onShikiError: (error) => {
              errors.push(error instanceof Error
                ? error.message
                : String(error))
            },
          }),
        ],
      }),
    ],
  })
  return { parse, errors }
}
