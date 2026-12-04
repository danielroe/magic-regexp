<script setup lang="ts">
import { examples } from '~/composables/usePattern'

const props = defineProps<{
  state: PatternState
}>()

const id = useId()

function choose(literal: string) {
  props.state.text.value = literal
}
</script>

<template>
  <div class="examples needs-js">
    <p :id="id" class="examples-label">
      Examples
    </p>
    <ul :aria-labelledby="id">
      <li v-for="example in examples" :key="example.name">
        <button
          type="button"
          class="button button-small"
          @click="choose(example.literal)"
        >
          {{ example.name }}
        </button>
      </li>
    </ul>
  </div>
</template>

<style>
.examples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}

.examples-label {
  font-size: var(--text-small);
  font-weight: 700;
  color: var(--muted);
}

.examples ul {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
