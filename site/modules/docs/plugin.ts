import type { ElementNode, Node } from 'comark'

import { defineComarkPlugin } from 'comark'
import { textContent } from 'comark/utils'

export interface DocAction {
  name: string
  to: string
}

export interface DocHero {
  title?: string
  description?: string
  actions: DocAction[]
}

const isElement = (node: Node): node is ElementNode => Array.isArray(node) && typeof node[0] === 'string'

const childrenOf = (node: ElementNode) => node.slice(2) as Node[]

function slot(node: ElementNode, name: string): ElementNode | undefined {
  return childrenOf(node).find((child): child is ElementNode => isElement(child) && child[0] === 'template' && child[1].name === name)
}

function withBase(href: string, base: string): string {
  return href.startsWith('/') && !href.startsWith(base)
    ? base + href
    : href
}

/**
 * Fits the docs content to the site: root-relative links move under `base`, heading levels start at `h2` and never
 * skip, code blocks gain a caption with their file name, tables scroll in their own labelled region, slot titles
 * lose their paragraph, and the `hero` component moves into `meta.hero` for the page header.
 */
export default defineComarkPlugin<{ base: string }, { hero?: DocHero }>(options => ({
  name: 'site-docs',
  post(state) {
    const base = options?.base ?? ''
    let previousLevel = 1
    let lastHeading = 'Table'
    const visit = (nodes: Node[]): Node[] => nodes.flatMap((node): Node[] => {
      if (!isElement(node))
        return [node]
      const [tag, attributes] = node
      if (tag === 'hero') {
        const actions = (attributes[':actions'] ?? []) as DocAction[]
        state.tree.meta.hero = {
          title: textContent(slot(node, 'title') ?? ['template', {}]).trim() || undefined,
          description: textContent(slot(node, 'description') ?? ['template', {}]).trim() || undefined,
          actions: actions.map(({ name, to }) => ({
            name,
            to: withBase(to, base),
          })),
        }
        return []
      }
      if (tag === 'pm-install') {
        return [
          [
            'figure',
            { class: 'code-block' },
            [
              'pre',
              { language: 'bash' },
              [
                'code',
                { class: 'language-bash' },
                `npm install ${attributes.name ?? ''}`,
              ],
            ],
          ],
        ]
      }
      if (tag === 'thead' && !textContent(node).trim())
        return []

      let children = visit(childrenOf(node))
      if (tag === 'template' && attributes.name === 'title') {
        children = children.flatMap(child => isElement(child) && child[0] === 'p'
          ? childrenOf(child)
          : [child])
      }
      const element: ElementNode = [tag, attributes, ...children]
      const level = /^h([1-6])$/.exec(tag)?.[1]
      if (level) {
        const clamped = Math.min(Math.max(Number(level), 2), previousLevel + 1)
        element[0] = `h${clamped}`
        previousLevel = clamped
        lastHeading = textContent(element).trim()
      }
      if (tag === 'a' && typeof attributes.href === 'string') {
        element[1] = {
          ...attributes,
          href: withBase(attributes.href, base),
        }
      }
      if (tag === 'pre' && typeof attributes.filename === 'string') {
        return [
          [
            'figure',
            { class: 'code-block' },
            ['figcaption', {}, attributes.filename],
            element,
          ],
        ]
      }
      if (tag === 'pre') {
        return [
          [
            'figure',
            { class: 'code-block' },
            element,
          ],
        ]
      }
      if (tag === 'table') {
        return [
          [
            'div',
            {
              'class': 'table-scroll',
              'role': 'region',
              'tabindex': '0',
              'aria-label': lastHeading,
            },
            element,
          ],
        ]
      }
      return [element]
    })
    state.tree.nodes = visit(state.tree.nodes)
  },
}))
