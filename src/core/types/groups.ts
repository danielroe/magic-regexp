/**
 * A capture group as `[name, text]`. `name` is `null` for an anonymous group,
 * and `text` includes `undefined` when a match can leave the group unset.
 */
export type Group = [name: string | null, text: string | undefined]

export type OptionalGroups<G extends Group[]> = { [I in keyof G]: [G[I][0], G[I][1] | undefined] }

export type UnmatchedGroups<G extends Group[]> = { [I in keyof G]: [G[I][0], undefined] }

export type WideGroups<G extends Group[]> = {
  [I in keyof G]: [G[I][0], [G[I][1]] extends [undefined] ? undefined : G[I][1] extends string ? string : string | undefined]
}

export type GroupNames<G extends Group[]> = G[number][0] & string

export type Captures<G extends Group[]> = { [I in keyof G]: G[I][1] }
