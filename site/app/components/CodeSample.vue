<script setup lang="ts">
import type { MarkdownDocument as Document } from 'comark'

import { MarkdownDocument } from '@comark/vue'

const props = defineProps<{
  title: string
  code: string
  document: Document
  caption?: string
}>()

const { announce } = useStatus()
const moment = useTemplateRef<{ play: () => void }>('moment')
const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  try {
    await navigator.clipboard.writeText(props.code)
  }
  catch {
    return
  }
  copied.value = true
  moment.value?.play()
  announce('Copied')
  clearTimeout(timer)
  timer = setTimeout(() => {
    copied.value = false
  }, 2000)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <article class="sample">
    <div class="sample-claim">
      <h3>{{ title }}</h3>
      <div class="sample-text">
        <slot />
      </div>
    </div>
    <figure class="sample-code block">
      <div class="sample-bar">
        <figcaption v-if="caption" class="sample-caption">
          {{ caption }}
        </figcaption>
        <SparkleMoment ref="moment" class="sample-copy needs-js">
          <button type="button" class="button button-small" @click="copy">
            {{ copied ? 'Copied' : 'Copy' }}<span class="visually-hidden"> code: {{ title }}</span>
          </button>
        </SparkleMoment>
      </div>
      <MarkdownDocument class="code-text" :value="document" />
    </figure>
  </article>
</template>

<style>
.sample {
  display: grid;
  grid-template-columns: minmax(0, 17rem) minmax(0, 1fr);
  gap: var(--space-4) var(--space-6);
  align-items: start;
}

.sample-claim {
  display: grid;
  gap: var(--space-2);
  padding-top: var(--space-2);
}

.sample-claim h3 {
  font-size: 1.125rem;
}

.sample-text {
  color: var(--fg);
  max-width: 65ch;
}

.sample-code {
  margin: 0;
  display: grid;
  gap: var(--space-2);
  background: var(--surface);
  border: 1px solid var(--border);
}

.sample-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: var(--control-panel);
}

.sample-caption {
  color: var(--muted);
  font-size: var(--text-smallest);
  font-weight: 600;
}

.sample-copy {
  margin-left: auto;
}

@media (width < 52rem) {
  .sample {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
