/** One SVG path command. `values` holds the coordinates in the order the op takes them. */
export interface Command { op: 'M' | 'H' | 'V' | 'Q' | 'C', values: readonly number[] }

const AXES: Record<Command['op'], readonly ('x' | 'y')[]> = {
  M: ['x', 'y'],
  H: ['x'],
  V: ['y'],
  Q: ['x', 'y', 'x', 'y'],
  C: ['x', 'y', 'x', 'y', 'x', 'y'],
}

export function move(x: number, y: number): Command {
  return {
    op: 'M',
    values: [x, y],
  }
}

export function horizontal(x: number): Command {
  return {
    op: 'H',
    values: [x],
  }
}

export function vertical(y: number): Command {
  return {
    op: 'V',
    values: [y],
  }
}

export function quadratic(x1: number, y1: number, x: number, y: number): Command {
  return {
    op: 'Q',
    values: [x1, y1, x, y],
  }
}

export function cubic(x1: number, y1: number, x2: number, y2: number, x: number, y: number): Command {
  return {
    op: 'C',
    values: [x1, y1, x2, y2, x, y],
  }
}

export function shift(commands: readonly Command[], dx: number, dy: number): Command[] {
  return commands.map(({ op, values }) => ({
    op,
    values: values.map((value, index) => value + (AXES[op][index] === 'x'
      ? dx
      : dy)),
  }))
}

export function format(commands: readonly Command[]): string {
  return commands
    .map(({ op, values }) => `${op} ${values.map(formatNumber).join(' ')}`)
    .join(' ')
}

/** A number at the precision the diagram is drawn with: three decimals, without a negative zero. */
export function round(value: number): number {
  return Math.round(value * 1000) / 1000 + 0
}

/** A number as SVG writes it. */
export function formatNumber(value: number): string {
  return String(round(value))
}
