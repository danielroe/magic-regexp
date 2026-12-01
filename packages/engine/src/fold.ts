/**
 * Whether two characters match under the `i` flag, cached per code point: each folding class is an anchored `RegExp` built
 * from one of its members with the pattern's mode, so a code point costs one test at most.
 *
 * `unicode` matches the `u` or `v` flag of the pattern: it compares code points by simple case folding, and without it compares
 * UTF-16 code units as upper cased with the exceptions in the spec.
 */
export function createCaseFolder(unicode: boolean): (a: number, b: number) => boolean {
  const flags = `${unicode ? 'u' : ''}i`
  const classes: RegExp[] = []
  const ids = new Map<number, number>()

  function escape(codePoint: number): string {
    const hex = codePoint.toString(16)
    return unicode
      ? `\\u{${hex}}`
      : `\\u${hex.padStart(4, '0')}`
  }

  function idOf(codePoint: number): number {
    const known = ids.get(codePoint)
    if (known !== undefined)
      return known
    let id = classes.findIndex(regexp => regexp.test(String.fromCodePoint(codePoint)))
    if (id === -1) {
      classes.push(new RegExp(`^(?:${escape(codePoint)})$`, flags))
      id = classes.length - 1
    }
    ids.set(codePoint, id)
    return id
  }

  return (a, b) => a === b || idOf(a) === idOf(b)
}
