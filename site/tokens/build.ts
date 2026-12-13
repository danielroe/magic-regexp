import type { RGB } from './colour.ts'
import type { ColourToken, Theme } from './tokens.ts'

import { contrast, luminance, mix, over, parseHex, toHex } from './colour.ts'
import { colours, states, syntaxRoles, themes, washAlpha } from './tokens.ts'

export type ResolvedTheme = Record<ColourToken | 'bg-wash', string>

export interface PairResult {
  theme: Theme
  text: string
  ground: string
  ratio: number
  floor: number
  pass: boolean
}

const washes = ['wash-1', 'wash-2', 'wash-3'] as const

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) {
    return [
      items.slice(),
    ]
  }
  return items.flatMap((item, index) =>
    permutations([
      ...items.slice(0, index),
      ...items.slice(index + 1),
    ]).map(rest => [item, ...rest]))
}

/**
 * The ground under overlapping washes: of every way two washes can stack on `bg` at their peak,
 * the darkest in a light theme and the lightest in a dark one. The washes are laid out so that three never overlap.
 */
export function deriveBgWash(theme: Theme): string {
  const index = themes.indexOf(theme)
  const bg = colours.bg[index]!
  const stacks = [
    ...permutations([washes[0], washes[1]]),
    ...permutations([washes[0], washes[2]]),
    ...permutations([washes[1], washes[2]]),
  ]
  const composites = stacks.map(stack => stack.reduce<RGB>((ground, wash) => over(ground, colours[wash][index]!, washAlpha), parseHex(bg)))
  const pick = theme === 'light'
    ? composites.reduce((a, b) => luminance(b) < luminance(a)
        ? b
        : a)
    : composites.reduce((a, b) => luminance(b) > luminance(a)
        ? b
        : a)
  return toHex(pick)
}

export function resolveTheme(theme: Theme): ResolvedTheme {
  const index = themes.indexOf(theme)
  const resolved = Object.fromEntries(Object.entries(colours).map(([name, pair]) => [name, pair[index]])) as Record<ColourToken, string>
  return {
    ...resolved,
    'bg-wash': deriveBgWash(theme),
  }
}

/** Points along `linear-gradient(100deg, accent, accent-2 55%, info)`, as sRGB interpolation produces them. */
export function iridescentSamples(resolved: ResolvedTheme, count = 45): Array<{ at: number, colour: string }> {
  return Array.from({ length: count }, (_, i) => {
    const at = i / (count - 1)
    const colour = at <= 0.55
      ? mix(resolved.accent, resolved['accent-2'], at / 0.55)
      : mix(resolved['accent-2'], resolved.info, (at - 0.55) / 0.45)
    return {
      at,
      colour: toHex(colour),
    }
  })
}

const grounds = ['bg', 'bg-wash', 'surface', 'sunken'] as const
const syntaxText = syntaxRoles.map(role => `syntax-${role}` as const)
const tints = [
  ...syntaxRoles.map(role => `syntax-${role}-tint` as const),
  ...states.map(state => `${state}-bg` as const),
]

/** Every pair G1 holds to its floor. Text pairs need 4.5:1, focus and UI boundaries 3:1. */
export function enumeratePairs(): Array<{ text: string, ground: string, floor: number }> {
  const pairs: Array<{ text: string, ground: string, floor: number }> = []
  const seen = new Set<string>()
  const add = (texts: readonly string[], on: readonly string[], floor: number) => {
    for (const text of texts) {
      for (const ground of on) {
        if (seen.has(`${text} ${ground}`))
          continue
        seen.add(`${text} ${ground}`)
        pairs.push({ text, ground, floor })
      }
    }
  }
  add([
    'fg',
    'muted',
    'accent-text',
    'accent-2',
  ], grounds, 4.5)
  add(['fg'], ['hl', ...tints], 4.5)
  add([
    ...syntaxText,
    'muted',
    ...states,
  ], [
    ...grounds,
    'hl',
    ...tints,
  ], 4.5)
  add(['on-accent'], ['accent'], 4.5)
  add(['border-strong', 'focus'], grounds, 3)
  for (let step = 1; step <= 5; step++)
    add([`heat-${step}-text`], [`heat-${step}`], 4.5)
  return pairs
}

export function checkTheme(theme: Theme): PairResult[] {
  const resolved = resolveTheme(theme) as Record<string, string>
  const results: PairResult[] = enumeratePairs().map(({ text, ground, floor }) => {
    const ratio = contrast(resolved[text]!, resolved[ground]!)
    return {
      theme,
      text,
      ground,
      ratio,
      floor,
      pass: ratio >= floor,
    }
  })
  for (const { at, colour } of iridescentSamples(resolved as ResolvedTheme)) {
    const ratio = contrast(resolved['on-accent']!, colour)
    results.push({
      theme,
      text: 'on-accent',
      ground: `iridescent@${Math.round(at * 100)}%`,
      ratio,
      floor: 4.5,
      pass: ratio >= 4.5,
    })
  }
  return results
}

function rgbChannels(hex: string): string {
  return parseHex(hex).join(' ')
}

function declarations(resolved: ResolvedTheme): string {
  const lines = Object.entries(resolved).map(([name, value]) => `  --${name}: ${value};`)
  for (const wash of washes)
    lines.push(`  --${wash}-soft: rgb(${rgbChannels(resolved[wash])} / ${washAlpha});`)
  return lines.join('\n')
}

export function tokensCss(): string {
  const [light, dark] = themes.map(resolveTheme) as [ResolvedTheme, ResolvedTheme]
  return [
    `:root {\n  color-scheme: light;\n${declarations(light)}\n}`,
    `:root[data-theme='dark'] {\n  color-scheme: dark;\n${declarations(dark)}\n}`,
    '',
  ].join('\n\n')
}

export interface TokenBuild {
  css: string
  results: PairResult[]
  failures: PairResult[]
}

export function buildTokens(): TokenBuild {
  const results = themes.flatMap(checkTheme)
  return {
    css: tokensCss(),
    results,
    failures: results.filter(result => !result.pass),
  }
}

export function formatFailures(failures: PairResult[]): string {
  return failures
    .map(f => `  ${f.theme}: ${f.text} on ${f.ground} is ${f.ratio.toFixed(2)}:1, below ${f.floor}:1`)
    .join('\n')
}
