import { formatLiteral } from '~/utils/pattern'

function shorten(text: string, max = 40): string {
  return text.length > max
    ? `${text.slice(0, max - 1)}\u2026`
    : text
}

/** Sets the document title to the route name, led by the current pattern when there is one. */
export function usePatternTitle(state: PatternState, route: string) {
  useHead({
    title: computed(() => {
      const current = state.current.value
      return current
        ? `${shorten(formatLiteral(current.literal.source, current.literal.flags))} · ${route}`
        : route
    }),
  })
}
