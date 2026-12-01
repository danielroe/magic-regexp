function isLeadSurrogate(unit: number): boolean {
  return unit >= 0xD800 && unit <= 0xDBFF
}

function isTrailSurrogate(unit: number): boolean {
  return unit >= 0xDC00 && unit <= 0xDFFF
}

/** Code units the character covers. */
export function characterWidth(codePoint: number): number {
  return codePoint > 0xFFFF
    ? 2
    : 1
}

/** A code point as a `\u` escape, written the way the unicode mode parses it. */
export function escapeCodePoint(codePoint: number, unicode: boolean): string {
  const hex = codePoint.toString(16)
  return unicode
    ? `\\u{${hex}}`
    : `\\u${hex.padStart(4, '0')}`
}

/** Whether `at` is the second of the two code units of a surrogate pair. */
export function isPairTail(input: string, at: number): boolean {
  return at > 0 && at < input.length && isTrailSurrogate(input.charCodeAt(at)) && isLeadSurrogate(input.charCodeAt(at - 1))
}

/** The character that starts at `at`, `-1` when the input has none there. */
export function codePointAt(input: string, at: number): number {
  return at >= 0 && at < input.length
    ? input.codePointAt(at)!
    : -1
}

/** The character that ends at `at`, `-1` when the input has none there. */
export function codePointBefore(input: string, at: number): number {
  if (at <= 0 || at > input.length)
    return -1
  const unit = input.charCodeAt(at - 1)
  if (isTrailSurrogate(unit) && at >= 2 && isLeadSurrogate(input.charCodeAt(at - 2)))
    return (input.charCodeAt(at - 2) - 0xD800) * 0x400 + unit - 0xDC00 + 0x10000
  return unit
}
