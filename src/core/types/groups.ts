/**
 * A capture group as `[name, text]`. `name` is `null` for an anonymous group,
 * and `text` includes `undefined` when a match can leave the group unset.
 */
export type Group = [name: string | null, text: string | undefined]

/**
 * The groups a `raw` pattern contributes. The types cannot count the capture groups inside a
 * pattern, so a pattern that may contain one contributes `Group[]`, "some groups, unknown". A type with
 * a placeholder, such as `string` or `${string}z`, is a pattern that may contain one.
 */
export type RawGroups<Pattern extends string>
  = Pattern extends unknown
    ? Record<never, never> extends Record<Pattern, unknown>
      ? Group[]
      : Pattern extends `${string}(${string}` ? Group[] : []
    : never

export type OptionalGroups<G extends Group[]> = { [I in keyof G]: [G[I][0], G[I][1] | undefined] }

export type UnmatchedGroups<G extends Group[]> = { [I in keyof G]: [G[I][0], undefined] }

export type WideGroups<G extends Group[]> = {
  [I in keyof G]: [G[I][0], [G[I][1]] extends [undefined] ? undefined : G[I][1] extends string ? string : string | undefined]
}

export type GroupNames<G extends Group[]> = G[number][0] & string

/** The named groups of a group map, as an object type. */
export type NamedGroups<G extends Group[]> = { [E in G[number] as E[0] & string]: E[1] }

export type Captures<G extends Group[]> = { [I in keyof G]: G[I][1] }
