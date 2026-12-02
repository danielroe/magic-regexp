const TAG = /<(\/?)([A-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/gi
const ENTITY = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/

function unescapedAmpersand(fragment: string): string | undefined {
  const found = ENTITY.exec(fragment)
  if (found)
    return fragment.slice(found.index)
}

/** Everything wrong with `svg` as a standalone XML document: unbalanced tags, a stray `<`, an unescaped `&`. */
export function problems(svg: string): string[] {
  const found: string[] = []
  const stack: string[] = []
  let index = 0
  let tags = 0

  for (const match of svg.matchAll(TAG)) {
    const text = svg.slice(index, match.index)
    if (text.includes('<'))
      found.push(`a < that does not start a tag: ${JSON.stringify(text)}`)
    const loose = unescapedAmpersand(text) ?? unescapedAmpersand(match[3] ?? '')
    if (loose)
      found.push(`an unescaped & at ${JSON.stringify(loose)}`)

    const name = match[2]!
    if (match[1]) {
      const open = stack.pop()
      if (open !== name)
        found.push(`</${name}> closes <${open ?? 'nothing'}>`)
    }
    else if (!match[4]) {
      stack.push(name)
    }

    tags++
    index = match.index + match[0].length
  }

  const text = svg.slice(index)
  if (text.includes('<'))
    found.push(`a < that does not start a tag: ${JSON.stringify(text)}`)
  if (stack.length)
    found.push(`unclosed ${stack.map(name => `<${name}>`).join(', ')}`)
  const opens = [
    ...svg.matchAll(/</g),
  ].length
  if (opens !== tags)
    found.push('a < was not matched by a well formed tag')

  return found
}

const ARITY: Record<string, number> = { M: 2, H: 1, V: 1, Q: 4, C: 6 }
const AXES: Record<string, readonly ('x' | 'y')[]> = {
  M: ['x', 'y'],
  H: ['x'],
  V: ['y'],
  Q: ['x', 'y', 'x', 'y'],
  C: ['x', 'y', 'x', 'y', 'x', 'y'],
}

/** Every x and y coordinate a path data string names, for checking it against the diagram's bounds. */
export function pathNumbers(d: string): { xs: number[], ys: number[] } {
  const xs: number[] = []
  const ys: number[] = []
  const commands = d.split(' ')
  for (let index = 0; index < commands.length;) {
    const op = commands[index]!
    const arity = ARITY[op]
    if (arity === undefined)
      throw new Error(`unknown path command ${JSON.stringify(op)} in ${JSON.stringify(d)}`)
    const values = commands.slice(index + 1, index + 1 + arity).map(Number)
    if (values.length !== arity || values.some(value => !Number.isFinite(value)))
      throw new Error(`malformed ${op} in ${JSON.stringify(d)}`)
    values.forEach((value, position) => (AXES[op]![position] === 'x'
      ? xs
      : ys).push(value))
    index += arity + 1
  }
  return { xs, ys }
}
