import { escapeCodePoint } from './characters'

/**
 * Whether two characters match under the `i` flag, through one anchored `RegExp` per code point, built from that code point
 * with the pattern's mode.
 *
 * `unicode` matches the `u` or `v` flag of the pattern: it compares code points by simple case folding, and without it compares
 * UTF-16 code units as upper cased with the exceptions in the spec.
 */
export function createCaseFolder(unicode: boolean): (a: number, b: number) => boolean {
  const flags = `${unicode ? 'u' : ''}i`
  const tests = new Map<number, RegExp>()

  function testOf(codePoint: number): RegExp {
    const known = tests.get(codePoint)
    if (known)
      return known
    const regexp = new RegExp(`^(?:${escapeCodePoint(codePoint, unicode)})$`, flags)
    tests.set(codePoint, regexp)
    return regexp
  }

  return (a, b) => a === b || testOf(a).test(String.fromCodePoint(b))
}
