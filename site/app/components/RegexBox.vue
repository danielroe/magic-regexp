<script setup lang="ts">
import type { ValidOutcome } from '~/composables/usePattern'
import type { Segment } from '~/utils/pattern'

import { invalidSegments, segmentsFor } from '~/utils/pattern'

const props = withDefaults(defineProps<{
  state: PatternState
  label?: string
}>(), { label: 'Regular expression' })

const emit = defineEmits<{
  /** A pattern that parsed, with its AST and node ids. Layer tokens carry the same ids in `data-node`. */
  parse: [outcome: ValidOutcome]
}>()

const id = useId()
const hintId = `${id}-hint`
const errorId = `${id}-error`

const segments = computed<Segment[]>(() => {
  const { outcome } = props.state
  if (outcome.value.ok)
    return segmentsFor(outcome.value.literal, outcome.value.parsed)
  return invalidSegments(outcome.value.literal, outcome.value.error)
})

watch(props.state.outcome, (outcome) => {
  if (outcome.ok)
    emit('parse', outcome)
}, { immediate: true })

const ready = ref(false)
onMounted(() => {
  ready.value = true
})

function onInput(event: Event) {
  props.state.text.value = (event.target as HTMLTextAreaElement).value
}
</script>

<template>
  <div class="regex-box" :class="{ 'regex-box-invalid': state.error.value }">
    <label :for="id" class="regex-label">{{ label }}</label>
    <div class="regex-ring">
      <div class="regex-field">
        <RegexLayer :segments="segments" :text="state.text.value" />
        <textarea
          :id="id"
          class="regex-input"
          rows="1"
          :value="state.text.value"
          :readonly="!ready"
          spellcheck="false"
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          :aria-describedby="`${hintId} ${errorId}`"
          :aria-invalid="state.error.value ? 'true' : undefined"
          @input="onInput"
          @keydown.enter.exact.prevent
        />
      </div>
    </div>
    <p :id="hintId" class="hint regex-hint">
      Type or paste a regex literal, like <code>/\d+/g</code>. Flags go after the closing slash.
    </p>
    <p :id="errorId" role="alert" class="regex-error">
      <template v-if="state.error.value">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" class="regex-error-icon">
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path d="M8 4v5M8 11.5v.5" stroke="var(--fail-bg)" stroke-width="1.8" stroke-linecap="round" />
        </svg>
        <span>{{ state.error.value.problem }} {{ state.error.value.where }}.</span>
      </template>
    </p>
  </div>
</template>

<style>
.regex-box {
  display: grid;
  gap: var(--space-2);
}

.regex-label {
  font-weight: 700;
  font-size: var(--text-small);
}

.regex-ring {
  border: var(--ring) solid transparent;
  border-radius: var(--radius-panel);
  background:
    linear-gradient(var(--surface), var(--surface)) padding-box,
    var(--iridescent) border-box;
}

.regex-field {
  display: grid;
}

.regex-layer,
.regex-input {
  grid-area: 1 / 1;
  margin: 0;
  padding: var(--space-3) var(--space-4) var(--space-2);
  border: 0;
  font-family: var(--font-code);
  font-size: var(--text-regex);
  font-weight: 400;
  font-variant-ligatures: none;
  letter-spacing: 0;
  line-height: 2.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: normal;
  tab-size: 2;
}

.regex-layer {
  position: relative;
  color: var(--fg);
  pointer-events: none;
}

.regex-input {
  position: relative;
  width: 100%;
  min-height: 100%;
  overflow: hidden;
  resize: none;
  border-radius: calc(var(--radius-panel) - var(--ring));
  background: transparent;
  color: transparent;
  caret-color: var(--fg);
}

.regex-input:focus-visible {
  outline-offset: calc(var(--ring) + 2px);
}

.regex-input::selection {
  background: color-mix(in srgb, var(--accent) 22%, transparent);
  color: transparent;
}

@media (pointer: coarse) {
  .regex-layer,
  .regex-input {
    font-size: max(1rem, var(--text-regex));
  }
}

.tok {
  border-radius: var(--radius-mark);
}

.role-literal {
  color: var(--syntax-literal);
}

.role-class {
  color: var(--syntax-class);
}

.role-quantifier {
  color: var(--syntax-quantifier);
  font-weight: 700;
}

.role-group {
  color: var(--syntax-group);
}

.role-assertion {
  color: var(--syntax-assertion);
}

.role-neutral {
  color: var(--muted);
}

.role-plain {
  color: var(--fg);
}

.tok-invalid {
  text-decoration: wavy underline var(--fail);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 0.3em;
  text-decoration-skip-ink: none;
}

.set {
  border-radius: var(--radius-mark);
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  text-decoration-line: underline;
  text-decoration-thickness: 1.5px;
  text-underline-offset: calc(0.28em + var(--depth) * 4px);
  text-decoration-skip-ink: none;
}

.set-literal {
  background: var(--syntax-literal-tint);
  text-decoration-color: var(--syntax-literal);
}

.set-class {
  background: var(--syntax-class-tint);
  text-decoration-color: var(--syntax-class);
}

.set-quantifier {
  background: var(--syntax-quantifier-tint);
  text-decoration-color: var(--syntax-quantifier);
}

.set-group {
  background: var(--syntax-group-tint);
  text-decoration-color: var(--syntax-group);
}

.set-assertion {
  background: var(--syntax-assertion-tint);
  text-decoration-color: var(--syntax-assertion);
}

.cap-anchor {
  position: relative;
}

.cap-label {
  position: absolute;
  left: 0;
  bottom: calc(100% + 1px);
  font-family: var(--font-ui);
  font-size: var(--text-label);
  font-weight: 700;
  line-height: 1;
  color: var(--syntax-group);
  white-space: nowrap;
  text-decoration: none;
}

.regex-hint code {
  font-size: 0.95em;
}

.regex-error {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-height: 0;
  color: var(--fail);
  font-size: var(--text-small);
  font-weight: 600;
}

.regex-error-icon {
  flex: none;
  margin-top: 0.1em;
}
</style>
