<script setup lang="ts">
import { nav, pages } from '#build/docs/index.mjs'
import { MarkdownDocument } from '@comark/vue'
import { DocsAlert, DocsCard, DocsCardGroup, DocsCodeGroup, DocsList } from '#components'

const components = {
  'alert': DocsAlert,
  'card': DocsCard,
  'card-group': DocsCardGroup,
  'code-group': DocsCodeGroup,
  'list': DocsList,
}

const route = useRoute()
const path = computed(() => route.path.replace(/\/$/, '') || '/docs')

const load = pages[path.value]
if (!load)
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
const doc = (await load()).default

useHead({
  title: doc.path === '/docs' ? 'Docs' : `${doc.title} · Docs`,
  meta: doc.description ? [{ name: 'description', content: doc.description }] : [],
})
</script>

<template>
  <div class="docs">
    <nav class="docs-nav" aria-label="Docs">
      <ul>
        <li>
          <NuxtLink to="/docs" class="docs-link">
            Overview
          </NuxtLink>
        </li>
        <li v-for="item in nav" :key="item.title">
          <template v-if="'items' in item">
            <p class="docs-group">
              {{ item.title }}
            </p>
            <ul>
              <li v-for="child in item.items" :key="child.path">
                <NuxtLink :to="child.path" class="docs-link">
                  {{ child.title }}
                </NuxtLink>
              </li>
            </ul>
          </template>
          <NuxtLink v-else :to="item.path" class="docs-link">
            {{ item.title }}
          </NuxtLink>
        </li>
      </ul>
    </nav>
    <main id="content" tabindex="-1" class="docs-main">
      <article class="docs-article">
        <header class="docs-head">
          <h1>{{ doc.title }}</h1>
          <p v-if="doc.description" class="docs-description">
            {{ doc.description }}
          </p>
          <ul v-if="doc.actions.length" class="docs-actions">
            <li v-for="action in doc.actions" :key="action.to">
              <NuxtLink :to="action.to" class="button">
                {{ action.name }}
              </NuxtLink>
            </li>
          </ul>
        </header>
        <MarkdownDocument class="docs-body" :value="doc.document" :components="components" />
      </article>
    </main>
  </div>
</template>

<style>
.docs {
  flex: 1;
  display: grid;
  grid-template-columns: 14rem minmax(0, 1fr);
  gap: var(--space-6);
  width: 100%;
  max-width: 76rem;
  margin: 0 auto;
  padding: var(--space-5) var(--space-5) var(--space-7);
}

.docs-nav ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.docs-nav > ul {
  position: sticky;
  top: var(--space-4);
  display: grid;
  gap: var(--space-1);
}

.docs-nav ul ul {
  display: grid;
  gap: var(--space-1);
}

.docs-group {
  margin: var(--space-3) 0 var(--space-1);
  padding: 0 var(--space-3);
  color: var(--muted);
  font-size: var(--text-smallest);
  font-weight: 700;
}

.docs-link {
  display: flex;
  align-items: center;
  min-height: var(--control-panel);
  padding: 0 var(--space-3);
  border-radius: var(--radius-pill);
  color: var(--fg);
  font-size: var(--text-small);
  text-decoration: none;
}

.docs-link:hover {
  background: var(--sunken);
}

.docs-link[aria-current='page'] {
  background: var(--sunken);
  color: var(--accent-text);
  font-weight: 700;
}

.docs-article {
  display: grid;
  gap: var(--space-5);
  max-width: 48rem;
}

.docs-head {
  display: grid;
  gap: var(--space-3);
}

.docs-head h1 {
  font-size: var(--text-h1);
  letter-spacing: -0.015em;
}

.docs-description {
  color: var(--muted);
  font-size: 1.125rem;
  max-width: 65ch;
}

.docs-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.docs-body {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.docs-body > * {
  margin: 0;
}

.docs-body p,
.docs-body li {
  max-width: 65ch;
}

.docs-body h2 {
  margin-top: var(--space-5);
  font-size: 1.375rem;
}

.docs-body h3 {
  margin-top: var(--space-3);
  font-size: 1.125rem;
}

.docs-body ul,
.docs-body ol {
  padding-left: var(--space-5);
}

.docs-body hr {
  width: 100%;
  border: 0;
  border-top: 1px solid var(--border);
}

.docs-body :not(pre) > code {
  padding: 0 0.2em;
  border-radius: var(--radius-mark);
  background: var(--sunken);
  font-size: 0.9em;
  overflow-wrap: anywhere;
}

.docs-body .code-block {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-block);
  background: var(--surface);
}

.docs-body .code-block figcaption {
  color: var(--muted);
  font-size: var(--text-smallest);
  font-weight: 600;
}

.docs-body pre {
  margin: 0;
  font-size: var(--text-code);
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.docs-body .code-group {
  display: grid;
  gap: var(--space-3);
}

.docs-body .note {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-block);
  background: var(--info-bg);
}

.docs-body .note p {
  color: var(--fg);
}

.docs-body .table-scroll {
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-block);
  background: var(--surface);
}

.docs-body table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-small);
}

.docs-body th,
.docs-body td {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border);
  text-align: left;
  vertical-align: top;
}

.docs-body tr:last-child td {
  border-bottom: 0;
}

.docs-body td:first-child {
  min-width: 10rem;
}

.docs-body .cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--space-4);
  padding: 0;
  list-style: none;
}

.docs-body .cards li {
  display: grid;
  gap: var(--space-2);
  align-content: start;
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-block);
  background: var(--surface);
}

.docs-body .cards h2 {
  margin: 0;
  font-size: 1.0625rem;
}

@media (width < 52rem) {
  .docs {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }

  .docs-nav > ul {
    position: static;
  }
}

@media (width < 40rem) {
  .docs {
    padding: var(--space-4) var(--space-4) var(--space-6);
  }
}
</style>
