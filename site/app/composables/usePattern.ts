import type { ParseOutcome } from '~/utils/pattern'

import { parseLiteral } from '~/utils/pattern'

export type ValidOutcome = Extract<ParseOutcome, { ok: true }>

export interface PatternExample {
  name: string
  literal: string
}

export const examples: PatternExample[] = [
  { name: 'Semver', literal: String.raw`/(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)(?:-(?<prerelease>[\w.-]+))?/` },
  { name: 'Date', literal: String.raw`/^(?<year>\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\d|3[01])$/` },
  { name: 'Email', literal: String.raw`/^(?<local>[\w.+-]+)@(?<domain>[\w-]+(?:\.[\w-]+)+)$/` },
  { name: 'Hex colour', literal: String.raw`/^#?[a-f0-9]{6}$/i` },
  { name: 'Time', literal: String.raw`/\b(?<hours>[01]\d|2[0-3]):(?<minutes>[0-5]\d)\b/g` },
  { name: 'URL', literal: String.raw`/^https?:\/\/(?<host>[\w-]+(?:\.[\w-]+)+)(?<path>\/[^\s?#]*)?$/` },
  { name: 'Price', literal: String.raw`/(?<=\$)\d+(?:\.\d{2})?/g` },
]

export const defaultExample = examples[0]!

/**
 * The pattern typed in a regex box. `outcome` follows every keystroke, while `current` holds the
 * last pattern that parsed, which is what panels show while the box is invalid.
 */
export function usePattern(initial = defaultExample.literal) {
  const text = ref(initial)
  const outcome = computed(() => parseLiteral(text.value))
  const empty = computed(() => !text.value.trim() || text.value.trim() === '/' || text.value.trim() === '//')

  const initialOutcome = outcome.value
  const current = shallowRef<ValidOutcome | null>(initialOutcome.ok && !empty.value
    ? initialOutcome
    : null)
  watch(outcome, (next) => {
    if (next.ok)
      current.value = empty.value ? null : next
  })

  const error = computed(() => outcome.value.ok ? null : outcome.value.error)
  const stale = computed(() => !!error.value)

  return {
    text,
    outcome,
    current,
    empty,
    error,
    stale,
  }
}

export type PatternState = ReturnType<typeof usePattern>
