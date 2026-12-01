import type { Flag } from './core/flags'
import type { Group, WideGroups } from './core/types/groups'
import type { AnyMagicRegExp, MagicRegExp, MagicRegExpMatchArray, MatchResult, NonGlobalMagicRegExp, Replacer } from './core/types/magic-regexp'
import type { InputSource, Sequenced } from './core/types/sources'
import type { TextPart } from './core/types/text'

import { exactly } from './core/inputs'

/** The flags in the order a regular expression reports them. */
type FlagString<Flags extends Flag>
  = `${'d' extends Flags ? 'd' : ''}${'g' extends Flags ? 'g' : ''}${'i' extends Flags ? 'i' : ''}${'m' extends Flags ? 'm' : ''}${'s' extends Flags ? 's' : ''}${'u' extends Flags ? 'u' : ''}${'v' extends Flags ? 'v' : ''}${'y' extends Flags ? 'y' : ''}`

/** Ignoring case leaves no literal text to rely on, so every group widens to `string`. */
type CreatedWithFlags<V extends string, G extends Group[], T extends TextPart[], Flags extends Flag> = 'i' extends Flags
  ? MagicRegExp<`/${V}/${FlagString<Flags>}`, WideGroups<G>, Flags, [string]>
  : MagicRegExp<`/${V}/${FlagString<Flags>}`, G, Flags, T>

export const createRegExp: {
  /** Create Magic RegExp from Input helpers and string (string will be sanitized) */
  <Inputs extends InputSource[]>(...inputs: Inputs): MagicRegExp<`/${Sequenced<Inputs>['value']}/`, Sequenced<Inputs>['groups'], never, Sequenced<Inputs>['text']>
  <Inputs extends InputSource[], Flags extends Flag>(
    ...inputs: [...Inputs, readonly Flags[] | Set<Flags>]
  ): CreatedWithFlags<Sequenced<Inputs>['value'], Sequenced<Inputs>['groups'], Sequenced<Inputs>['text'], Flags>
} = (...inputs: any[]) => {
  const flags
    = inputs.length > 1
      && (Array.isArray(inputs[inputs.length - 1]) || inputs[inputs.length - 1] instanceof Set)
      ? inputs.pop()
      : undefined
  return new RegExp(exactly(...inputs).toString(), [
    ...(flags || ''),
  ].join('')) as any
}

export * from './core/flags'
export * from './core/inputs'
export type { InferGroups, InferString } from './core/types/infer'
export type { MagicRegExp, MagicRegExpMatchArray }

// Add additional overload to global String object types to allow for typed capturing groups
declare global {
  interface String {
    match<R extends AnyMagicRegExp>(regexp: R): MatchResult<R>

    /** @deprecated String.matchAll requires global flag to be set. */
    matchAll<R extends NonGlobalMagicRegExp>(regexp: R): never
    matchAll<R extends AnyMagicRegExp>(regexp: R): IterableIterator<MagicRegExpMatchArray<R>>

    replace<R extends AnyMagicRegExp>(searchValue: R, replaceValue: string | Replacer<R>): string

    /** @deprecated String.replaceAll requires global flag to be set. */
    replaceAll<R extends NonGlobalMagicRegExp>(
      searchValue: R,
      replaceValue: string | ((substring: string, ...args: any[]) => string)
    ): never
    replaceAll<R extends AnyMagicRegExp>(searchValue: R, replaceValue: string | Replacer<R>): string
  }
}
