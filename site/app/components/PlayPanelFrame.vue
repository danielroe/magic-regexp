<script setup lang="ts">
import type { Direction } from '~/composables/usePlayLayout'

const props = defineProps<{
  title: string
  collapsed: boolean
  moves: Direction[]
}>()

const emit = defineEmits<{
  toggle: []
  move: [direction: Direction]
}>()

const id = useId()
const menuOpen = ref(false)
const root = useTemplateRef<HTMLElement>('root')
const moveButton = useTemplateRef<HTMLButtonElement>('moveButton')

const labels: Record<Direction, string> = { left: 'Move left', right: 'Move right', up: 'Move up', down: 'Move down' }

function closeMenu(refocus = false) {
  menuOpen.value = false
  if (refocus)
    moveButton.value?.focus()
}

function onFocusOut(event: FocusEvent) {
  if (!root.value?.querySelector('.panel-move-wrap')?.contains(event.relatedTarget as Node | null))
    menuOpen.value = false
}

function choose(direction: Direction) {
  menuOpen.value = false
  emit('move', direction)
}

defineExpose({ focusMove: () => moveButton.value?.focus() })

watch(() => props.moves, (moves) => {
  if (!moves.length)
    menuOpen.value = false
})
</script>

<template>
  <section ref="root" class="panel play-panel" :class="{ 'play-panel-collapsed': collapsed }" :aria-labelledby="`${id}-title`">
    <div class="panel-header">
      <h2 :id="`${id}-title`">
        <button
          type="button"
          class="panel-toggle"
          :aria-expanded="!collapsed"
          :aria-controls="`${id}-body`"
          @click="emit('toggle')"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" class="panel-chevron">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          {{ title }}
        </button>
      </h2>
      <div class="panel-move-wrap needs-js" @focusout="onFocusOut" @keydown.esc="closeMenu(true)">
        <button
          ref="moveButton"
          type="button"
          class="button button-tool panel-move"
          :aria-expanded="menuOpen"
          :aria-controls="`${id}-moves`"
          @click="menuOpen = !menuOpen"
        >
          Move<span class="visually-hidden"> {{ title }}</span>
        </button>
        <ul v-show="menuOpen" :id="`${id}-moves`" class="panel-moves">
          <li v-for="direction in moves" :key="direction">
            <button type="button" class="panel-move-choice" @click="choose(direction)">
              {{ labels[direction] }}<span class="visually-hidden"> {{ title }}</span>
            </button>
          </li>
        </ul>
      </div>
    </div>
    <div v-show="!collapsed" :id="`${id}-body`" class="panel-body play-panel-body">
      <slot />
    </div>
  </section>
</template>

<style>
.panel-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-tool);
  padding: 0 var(--space-2) 0 0;
  border: 0;
  border-radius: var(--radius-mark);
  background: none;
  color: var(--fg);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.panel-chevron {
  flex: none;
}

.panel-toggle[aria-expanded='false'] .panel-chevron {
  transform: rotate(-90deg);
}

.panel-move-wrap {
  position: relative;
}

.panel-moves {
  position: absolute;
  top: calc(100% + var(--space-1));
  right: 0;
  z-index: 5;
  display: grid;
  gap: var(--space-1);
  min-width: 10rem;
  margin: 0;
  padding: var(--space-2);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-block);
  background: var(--surface);
  list-style: none;
}

.panel-move-choice {
  width: 100%;
  min-height: var(--control-panel);
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-pill);
  background: none;
  color: var(--fg);
  font: inherit;
  font-size: var(--text-small);
  text-align: left;
  cursor: pointer;
}

.panel-move-choice:hover {
  background: var(--sunken);
}

.play-panel-body {
  overflow: auto;
}
</style>
