import type { Feature } from './features'

import { FEATURES } from './features'

/** What `regexpArbitrary` is allowed to generate. */
export interface RegexpArbitraryOptions {
  /**
   * Maximum nesting of groups, character classes and lookarounds. Defaults to `3`.
   */
  depth?: number
  /**
   * Largest count used in a quantifier. Defaults to `3`.
   */
  maxRepeat?: number
  /**
   * Longest source a pattern may have. Defaults to `60`.
   */
  maxLength?: number
  /**
   * Flags a pattern may be given. `u` and `v` also decide which unicode mode the source is
   * generated for, so leaving one of them out never produces a pattern that needs it.
   * Defaults to `dgimsyuv`.
   */
  flags?: string
  /**
   * The only syntax features a pattern may use. Defaults to every {@link Feature}. A pattern whose
   * source holds anything else is dropped, whatever the other options allow.
   */
  features?: ReadonlySet<Feature>
  /**
   * Allow `v`-mode sources (nested classes, `&&`, `--`, `\q{...}`, properties of strings).
   * Defaults to `true`.
   */
  unicodeSets?: boolean
  /**
   * Allow lookahead and lookbehind. Defaults to `true`.
   */
  lookaround?: boolean
  /**
   * Allow numbered and named backreferences. Defaults to `true`.
   */
  backreferences?: boolean
  /**
   * Allow `(?i:...)`-style modifier groups. Defaults to `true`.
   */
  modifiers?: boolean
  /**
   * Allow `\p{...}` and `\P{...}`. Defaults to `true`.
   */
  properties?: boolean
  /**
   * Allow the legacy syntax that only exists outside unicode mode: octal escapes, identity
   * escapes of non-syntax characters, single brackets and quantified lookahead.
   * Defaults to `true`.
   */
  annexB?: boolean
  /**
   * Leave out backreferences and lookaround, so every generated pattern is regular.
   * Defaults to `false`.
   */
  regularSubset?: boolean
  /**
   * Only generate patterns whose matching work stays proportional to the input: no `*`, `+` or
   * `{n,}`, and nothing that repeats is repeated. Defaults to `false`.
   */
  safe?: boolean
}

export interface ResolvedOptions {
  depth: number
  maxRepeat: number
  maxLength: number
  flags: string
  annexB: boolean
  safe: boolean
  features: ReadonlySet<Feature>
}

export function resolveOptions(options: RegexpArbitraryOptions): ResolvedOptions {
  const features = new Set(options.features ?? FEATURES)

  const without = (...names: Feature[]) => {
    for (const name of names)
      features.delete(name)
  }

  if (options.lookaround === false)
    without('lookahead', 'lookbehind')
  if (options.backreferences === false)
    without('backreference', 'named-backreference')
  if (options.modifiers === false)
    without('modifiers')
  if (options.properties === false)
    without('property')
  if (options.unicodeSets === false)
    without('flag-v', 'class-nested', 'class-set-operation', 'class-string')
  if (options.regularSubset)
    without('lookahead', 'lookbehind', 'backreference', 'named-backreference')

  return {
    depth: Math.max(0, options.depth ?? 3),
    maxRepeat: Math.max(0, options.maxRepeat ?? 3),
    maxLength: Math.max(0, options.maxLength ?? 60),
    flags: options.flags ?? 'dgimsyuv',
    annexB: options.annexB ?? true,
    safe: options.safe ?? false,
    features,
  }
}
