export const themes = ['light', 'dark'] as const
export type Theme = typeof themes[number]

export const syntaxRoles = [
  'literal',
  'class',
  'quantifier',
  'group',
  'assertion',
] as const
export type SyntaxRole = typeof syntaxRoles[number]

export const states = ['pass', 'fail', 'warn', 'info'] as const

type Pair = readonly [light: string, dark: string]

/**
 * The single source of the site's colour tokens. `bg-wash` is not listed: the token build derives it from `bg` and the washes.
 * Every value is indicative and has to keep the pairs in `build.ts` above their floors.
 */
export const colours = {
  'bg': ['#fef7fb', '#2a0f25'],
  'surface': ['#ffffff', '#32212e'],
  'sunken': ['#fcecf4', '#24031f'],
  'border': ['#eedbe5', '#5a2d51'],
  'border-strong': ['#926fa1', '#85717b'],
  'fg': ['#3b2246', '#fce8f2'],
  'muted': ['#775586', '#c3acb7'],
  'accent': ['#cc3599', '#f387c7'],
  'on-accent': ['#ffffff', '#1e0a16'],
  'accent-text': ['#b12083', '#feb3dd'],
  'focus': ['#b12083', '#feb3dd'],
  'accent-2': ['#7b46b4', '#d7bcff'],
  'hl': ['#fff4b1', '#4e4200'],
  'wash-1': ['#d446a1', '#d446a1'],
  'wash-2': ['#975ed7', '#975ed7'],
  'wash-3': ['#2193e0', '#2193e0'],
  'pass': ['#017137', '#67c584'],
  'pass-bg': ['#ddf8e3', '#00421c'],
  'fail': ['#ab3a33', '#ff958a'],
  'fail-bg': ['#ffebe8', '#5e221d'],
  'warn': ['#885703', '#e7a64c'],
  'warn-bg': ['#ffedd8', '#502f00'],
  'info': ['#0062b2', '#72b7ff'],
  'info-bg': ['#e6f2ff', '#093661'],
  'heat-1': ['#fee7f3', '#341e2b'],
  'heat-2': ['#fdc4e3', '#582c46'],
  'heat-3': ['#ed9ecb', '#853e69'],
  'heat-4': ['#d670ad', '#c05d99'],
  'heat-5': ['#9d1f74', '#f776c4'],
  'heat-1-text': ['#3b2246', '#fce8f2'],
  'heat-2-text': ['#3b2246', '#fce8f2'],
  'heat-3-text': ['#3b2246', '#fce8f2'],
  'heat-4-text': ['#3b2246', '#1e0a16'],
  'heat-5-text': ['#ffffff', '#1e0a16'],
  'syntax-literal': ['#017137', '#7fd69b'],
  'syntax-literal-tint': ['#ddf8e3', '#123d24'],
  'syntax-class': ['#1063ae', '#8cc4ff'],
  'syntax-class-tint': ['#e6f2ff', '#15304f'],
  'syntax-quantifier': ['#905203', '#f0b56a'],
  'syntax-quantifier-tint': ['#ffecde', '#43290c'],
  'syntax-group': ['#9b3f78', '#ffa3d8'],
  'syntax-group-tint': ['#ffe9f4', '#4f1b3c'],
  'syntax-assertion': ['#6c50ab', '#c9b4ff'],
  'syntax-assertion-tint': ['#f1eefe', '#33275a'],
} as const satisfies Record<string, Pair>

export type ColourToken = keyof typeof colours

/** Peak alpha of each wash on the ground. */
export const washAlpha = 0.1
