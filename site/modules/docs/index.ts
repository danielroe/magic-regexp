import type { MarkdownDocument } from 'comark'
import type { DocAction } from './plugin.ts'

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { addTemplate, addTypeTemplate, defineNuxtModule, updateTemplates } from 'nuxt/kit'
import { createParser } from './parser.ts'
import docsPlugin from './plugin.ts'

export interface DocPage {
  path: string
  title: string
  description?: string
  navigation: boolean
  actions: DocAction[]
  document: MarkdownDocument
}

export interface DocNavItem {
  title: string
  path: string
}

export interface DocNavGroup {
  title: string
  items: DocNavItem[]
}

const base = '/docs'

function withoutOrder(segment: string): string {
  return segment.replace(/^\d+\./, '')
}

function walk(dir: string): string[] {
  return readdirSync(dir)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .flatMap((entry) => {
      const full = join(dir, entry)
      if (statSync(full).isDirectory())
        return walk(full)
      return entry.endsWith('.md')
        ? [full]
        : []
    })
}

function routeFor(file: string, root: string): string {
  const segments = relative(root, file).replace(/\.md$/, '').split('/').map(withoutOrder)
  if (segments.at(-1) === 'index')
    segments.pop()
  return [base, ...segments].join('/')
}

async function load(root: string) {
  const files = walk(root)
  const { parse, errors } = createParser({
    plugins: [
      docsPlugin({
        base,
        pages: files.map(file => routeFor(file, root)),
      }),
    ],
  })
  const pages: Array<DocPage & { file: string }> = []
  for (const file of files) {
    const { frontmatter, meta, nodes } = await parse(readFileSync(file, 'utf8'))
    const hero = meta.hero
    pages.push({
      path: routeFor(file, root),
      title: hero?.title ?? String(frontmatter.title ?? ''),
      description: hero?.description ?? frontmatter.description as string | undefined,
      navigation: frontmatter.navigation !== false,
      actions: hero?.actions ?? [],
      document: { frontmatter: {}, meta: {}, nodes },
      file,
    })
  }
  if (errors.length)
    throw new Error(`Docs code blocks failed to compile:\n${errors.join('\n')}`)
  const nav: Array<DocNavItem | DocNavGroup> = []
  for (const page of pages) {
    if (!page.navigation)
      continue
    const segments = relative(root, page.file).split('/')
    if (segments.length === 1) {
      nav.push({ title: page.title, path: page.path })
      continue
    }
    const title = withoutOrder(segments[0]!).replace(/^./, c => c.toUpperCase())
    let group = nav.find((item): item is DocNavGroup => 'items' in item && item.title === title)
    if (!group)
      nav.push(group = { title, items: [] })
    group.items.push({ title: page.title, path: page.path })
  }
  return { pages, nav }
}

function redirectPage(to: string): string {
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>This page has moved · magic-regexp</title>',
    `<link rel="canonical" href="${to}">`,
    `<script>location.replace(${JSON.stringify(to)}+location.hash)</script>`,
    `<noscript><meta http-equiv="refresh" content="0; url=${to}"></noscript>`,
    '</head>',
    `<body><p>This page now lives at <a href="${to}">${to}</a>.</p></body>`,
    '</html>',
    '',
  ].join('\n')
}

/**
 * Parses the markdown under `content/` with Comark at build time. Each page's document becomes a lazily imported
 * module, listed with the navigation in `#build/docs/index.mjs`, and every page is prerendered.
 *
 * Each page also keeps its former URL without the `/docs` prefix as a permanent redirect. Generated
 * output gets a page there that forwards the hash.
 */
export default defineNuxtModule({
  meta: { name: 'site-docs' },
  async setup(_options, nuxt) {
    const root = join(nuxt.options.rootDir, 'content')
    let docs = await load(root)

    const redirects = new Map(docs.pages
      .filter(page => page.path !== base)
      .map(page => [
        page.path.slice(base.length),
        page.path,
      ]))
    for (const [from, to] of redirects) {
      nuxt.options.routeRules[from] = {
        ...nuxt.options.routeRules[from],
        redirect: { to, status: 301 },
      }
    }

    addTemplate({
      filename: 'docs/index.mjs',
      getContents: () => [
        `export const nav = ${JSON.stringify(docs.nav)}`,
        `export const pages = {`,
        ...docs.pages.map((page, index) => `  ${JSON.stringify(page.path)}: () => import('#build/docs/page-${index}.mjs'),`),
        `}`,
        '',
      ].join('\n'),
    })
    for (const [index] of docs.pages.entries()) {
      addTemplate({
        filename: `docs/page-${index}.mjs`,
        getContents: () => {
          const { file: _file, ...page } = docs.pages[index]!
          return `export default ${JSON.stringify(page)}\n`
        },
      })
    }

    const types = JSON.stringify(join(nuxt.options.rootDir, 'modules/docs/index.ts'))
    addTypeTemplate({
      filename: 'types/docs.d.ts',
      getContents: () => [
        `declare module '#build/docs/index.mjs' {`,
        `  export const nav: Array<import(${types}).DocNavItem | import(${types}).DocNavGroup>`,
        `  export const pages: Record<string, () => Promise<{ default: import(${types}).DocPage }>>`,
        `}`,
        '',
      ].join('\n'),
    })

    nuxt.hook('prerender:routes', ({ routes }) => {
      for (const page of docs.pages)
        routes.add(page.path)
      for (const from of redirects.keys())
        routes.add(from)
    })

    nuxt.hook('nitro:init', (nitro) => {
      nitro.hooks.hook('prerender:generate', (route) => {
        const to = redirects.get(route.route)
        if (to)
          route.contents = redirectPage(to)
      })
    })

    nuxt.hook('builder:watch', async (_event, path) => {
      if (!path.startsWith('content/') && !join(nuxt.options.rootDir, path).startsWith(root))
        return
      docs = await load(root)
      await updateTemplates({
        filter: template => template.filename.startsWith('docs/'),
      })
    })
  },
})
