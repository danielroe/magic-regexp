const TAG = /<(\/?)([A-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/gi
const ENTITY = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/
// eslint-disable-next-line no-control-regex -- XML 1.0 has no representation for these code points
const INVALID_CHARACTER = /[\u0000-\u0008\v\f\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/u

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
  const invalid = INVALID_CHARACTER.exec(svg)
  if (invalid)
    found.push(`a character XML cannot carry: ${JSON.stringify(invalid[0])}`)

  return found
}

type Op = 'M' | 'H' | 'V' | 'Q' | 'C'

const ARITY: Record<Op, number> = { M: 2, H: 1, V: 1, Q: 4, C: 6 }
const AXES: Record<Op, readonly ('x' | 'y')[]> = {
  M: ['x', 'y'],
  H: ['x'],
  V: ['y'],
  Q: ['x', 'y', 'x', 'y'],
  C: ['x', 'y', 'x', 'y', 'x', 'y'],
}

const STEPS = 4

export interface Point {
  x: number
  y: number
}

function commands(d: string): { op: Op, values: number[] }[] {
  const parts = d.split(' ')
  const parsed: { op: Op, values: number[] }[] = []
  for (let index = 0; index < parts.length;) {
    const op = parts[index] as Op
    const arity = ARITY[op]
    if (arity === undefined)
      throw new Error(`unknown path command ${JSON.stringify(op)} in ${JSON.stringify(d)}`)
    const values = parts.slice(index + 1, index + 1 + arity).map(Number)
    if (values.length !== arity || values.some(value => !Number.isFinite(value)))
      throw new Error(`malformed ${op} in ${JSON.stringify(d)}`)
    parsed.push({ op, values })
    index += arity + 1
  }
  return parsed
}

/** Every x and y coordinate a path data string names, for checking it against the diagram's bounds. */
export function pathNumbers(d: string): { xs: number[], ys: number[] } {
  const xs: number[] = []
  const ys: number[] = []
  for (const { op, values } of commands(d)) {
    values.forEach((value, position) => (AXES[op][position] === 'x'
      ? xs
      : ys).push(value))
  }
  return { xs, ys }
}

/** The path as a polyline, with each curve sampled at quarters. */
export function polyline(d: string): Point[] {
  const points: Point[] = []
  let from: Point = { x: 0, y: 0 }
  for (const { op, values } of commands(d)) {
    if (op === 'Q' || op === 'C') {
      const controls: Point[] = []
      for (let index = 0; index + 1 < values.length; index += 2)
        controls.push({ x: values[index]!, y: values[index + 1]! })
      for (let step = 1; step <= STEPS; step++)
        points.push(at(from, controls, step / STEPS))
      from = controls[controls.length - 1]!
      continue
    }
    let to: Point
    if (op === 'H') {
      to = { x: values[0]!, y: from.y }
    }
    else if (op === 'V') {
      to = { x: from.x, y: values[0]! }
    }
    else {
      to = { x: values[0]!, y: values[1]! }
    }
    points.push(to)
    from = to
  }
  return points
}

function at(from: Point, controls: Point[], t: number): Point {
  const u = 1 - t
  if (controls.length === 2) {
    const [one, two] = controls as [Point, Point]
    return {
      x: u * u * from.x + 2 * u * t * one.x + t * t * two.x,
      y: u * u * from.y + 2 * u * t * one.y + t * t * two.y,
    }
  }
  const [one, two, three] = controls as [Point, Point, Point]
  return {
    x: u * u * u * from.x + 3 * u * u * t * one.x + 3 * u * t * t * two.x + t * t * t * three.x,
    y: u * u * u * from.y + 3 * u * u * t * one.y + 3 * u * t * t * two.y + t * t * t * three.y,
  }
}
