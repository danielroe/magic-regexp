import type { Mode } from './grammar'
import type { RegexpArbitraryOptions, ResolvedOptions } from './options'

import fc from 'fast-check'

import { featuresOf, flagFeature } from './features'
import { createGrammar, resolveSlots } from './grammar'
import { resolveOptions } from './options'

export { alphabet } from './alphabet'
export type { Feature } from './features'
export { FEATURES, featuresOf, featuresOfPattern, parsePattern } from './features'
export type { RegexpArbitraryOptions } from './options'

export interface RegexpPattern {
  source: string
  flags: string
}

/** Flag order as the `RegExp` `flags` getter reports it. */
const FLAG_ORDER = 'dgimsuvy'

/** An arbitrary of `{ source, flags }` pairs that `new RegExp` accepts. */
export function regexpArbitrary(options: RegexpArbitraryOptions = {}): fc.Arbitrary<RegexpPattern> {
  const resolved = resolveOptions(options)

  const modes: Mode[] = ['none']
  if (resolved.flags.includes('u') && resolved.features.has('flag-u'))
    modes.push('u')
  if (resolved.flags.includes('v') && resolved.features.has('flag-v'))
    modes.push('v')

  const branches = modes.map(mode => fc.record({
    source: createGrammar(mode, resolved).map(resolveSlots),
    flags: flagsArbitrary(mode, resolved),
  }))

  return fc.oneof({ withCrossShrink: true }, ...branches).filter(pattern => isValid(pattern, resolved))
}

function flagsArbitrary(mode: Mode, resolved: ResolvedOptions): fc.Arbitrary<string> {
  const optional = [...resolved.flags].filter((flag) => {
    const feature = flagFeature(flag)
    return flag !== 'u' && flag !== 'v' && feature !== undefined && resolved.features.has(feature)
  })
  const unicodeFlag = mode === 'none'
    ? ''
    : mode

  const chosen = optional.length === 0
    ? fc.constant<string[]>([])
    : fc.uniqueArray(fc.constantFrom(...optional), { maxLength: optional.length })

  return chosen.map((flags) => {
    const all = unicodeFlag === ''
      ? flags
      : [...flags, unicodeFlag]
    return [...all].sort((a, b) => FLAG_ORDER.indexOf(a) - FLAG_ORDER.indexOf(b)).join('')
  })
}

/** Catches any pair the grammar got wrong, so a consumer never sees an unparsable or over-long one. */
function isValid({ source, flags }: RegexpPattern, resolved: ResolvedOptions): boolean {
  if (source.length > resolved.maxLength)
    return false

  try {
    void new RegExp(source, flags)
    for (const feature of featuresOf(source, flags)) {
      if (!resolved.features.has(feature))
        return false
    }
    return true
  }
  catch {
    return false
  }
}
