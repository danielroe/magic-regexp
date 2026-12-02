/** A string the site can offer as a row, with the reason it is worth adding. */
export interface Sample {
  /** The string itself. */
  text: string
  /** One short sentence: why this string is offered. */
  reason: string
  /** Ids of the pattern parts the string exercises or breaks, as `ParsedRegExp` numbers them. */
  nodes: number[]
}

/** Suggested strings for one pattern. */
export interface Samples {
  /** Strings the pattern matches. */
  matches: Sample[]
  /** Small edits of a match that the pattern no longer matches. */
  nearMisses: Sample[]
}

export interface SamplesOptions {
  /** Most entries in each list. Defaults to `6`. */
  limit?: number
  /** Longest text, in UTF-16 code units. Defaults to `64`. */
  maxLength?: number
  /** Seed of the generator. Defaults to `DEFAULT_SEED`, so the same pattern always gives the same strings. */
  seed?: number
}
