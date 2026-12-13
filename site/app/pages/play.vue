<script setup lang="ts">
import type { Direction, PlayPanel } from '~/composables/usePlayLayout'

definePageMeta({ fill: true })

const state = usePattern()
usePatternTitle(state, 'Playground')

const { arrangement, moves, move, toggle } = usePlayLayout()

const panels: Record<PlayPanel, { title: string, empty: string }> = {
  strings: {
    title: 'Strings',
    empty: 'Strings to test the pattern against appear here, one row each with its result, along with suggested strings to add.',
  },
  explanation: {
    title: 'Explanation',
    empty: 'Each step of the pattern appears here in plain English.',
  },
  diagram: {
    title: 'Diagram',
    empty: 'A railroad diagram of the pattern appears here.',
  },
}

const frames: Partial<Record<PlayPanel, { focusMove: () => void }>> = {}

async function onMove(panel: PlayPanel, direction: Direction) {
  move(panel, direction)
  await nextTick()
  frames[panel]?.focusMove()
}

function weight(row: readonly PlayPanel[]): string {
  if (row.every(panel => arrangement.value.collapsed.includes(panel)))
    return 'auto'
  return `minmax(0, ${row.includes('strings') ? 3 : 2}fr)`
}

const rowTemplate = computed(() => arrangement.value.rows.map(weight).join(' '))
</script>

<template>
  <main id="content" tabindex="-1" class="play">
    <h1 class="visually-hidden">
      Playground
    </h1>
    <section class="play-pattern" aria-label="Pattern">
      <RegexBox :state="state" />
      <div class="play-pattern-foot">
        <RegexExamples :state="state" />
        <NoScriptNote />
      </div>
      <StaleNote :state="state" />
    </section>

    <div class="play-rows" :style="{ gridTemplateRows: rowTemplate }">
      <div
        v-for="row in arrangement.rows"
        :key="row.join()"
        class="play-row"
        :style="{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }"
      >
        <PlayPanelFrame
          v-for="panel in row"
          :key="panel"
          :ref="(frame) => { frames[panel] = frame as never }"
          :title="panels[panel].title"
          :collapsed="arrangement.collapsed.includes(panel)"
          :moves="moves(panel)"
          @toggle="toggle(panel)"
          @move="onMove(panel, $event)"
        >
          <p class="panel-empty">
            {{ panels[panel].empty }}
          </p>
        </PlayPanelFrame>
      </div>
    </div>

    <details class="play-dock panel">
      <summary class="play-dock-summary">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" class="panel-chevron">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        magic-regexp code
      </summary>
      <div class="panel-body">
        <p class="panel-empty">
          The magic-regexp code for the pattern appears here, with Copy code.
        </p>
      </div>
    </details>
  </main>
</template>

<style>
.play {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: var(--space-4);
  padding: 0 var(--space-5) var(--space-4);
}

.play-pattern {
  display: grid;
  gap: var(--space-2);
}

.play-pattern-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
}

.play-rows {
  display: grid;
  gap: var(--space-4);
  min-height: 0;
}

.play-row {
  display: grid;
  gap: var(--space-4);
  min-height: 0;
}

.play-dock-summary {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: calc(var(--control-panel) + var(--space-3));
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-panel);
  font-weight: 700;
  cursor: pointer;
  list-style: none;
}

.play-dock-summary::-webkit-details-marker {
  display: none;
}

.play-dock:not([open]) .panel-chevron {
  transform: rotate(-90deg);
}

.play-dock[open] .panel-body {
  max-height: 30dvh;
  overflow: auto;
}

@media (width < 64rem) {
  .play {
    grid-template-rows: none;
  }

  .play-rows {
    grid-template-rows: none !important;
  }

  .play-row {
    grid-template-columns: minmax(0, 1fr) !important;
  }

  .play-panel:not(.play-panel-collapsed) {
    min-height: 12rem;
  }
}

@media (width < 40rem) {
  .play {
    padding: 0 var(--space-4) var(--space-4);
  }
}
</style>
