/** What a box draws: a run of literal characters, a set, a class, an assertion or a backreference. */
export type BoxKind = 'literal' | 'set' | 'class' | 'assertion' | 'backreference'

/** What a frame encloses: a capturing group, a lookaround or a modifier group. */
export type FrameKind = 'capture' | 'lookaround' | 'modifier'

/** What a connector draws: the ordinary rail, an optional bypass or a loop back. */
export type PathKind = 'rail' | 'bypass' | 'loop'

export interface Point {
  x: number
  y: number
}

/** A box around the atoms that sit directly in a sequence. */
export interface Box {
  /** The node id of the atom the box is anchored to. For a run of literals, the first character. */
  node: number
  /** Every atom node id the box covers. A run of literals covers one id per character. */
  nodes: readonly number[]
  kind: BoxKind
  x: number
  y: number
  width: number
  height: number
  /** The source text of the covered nodes, as the pattern shows it. */
  label: string
  start: number
  end: number
}

/** A box around a subexpression that groups or modifies it. */
export interface Frame {
  node: number
  kind: FrameKind
  x: number
  y: number
  width: number
  height: number
  /** Height at which the rail enters and leaves the frame. */
  rail: number
  label: string
  /** The capture number, for a `capture` frame. */
  number?: number
  /** The capture name, for a named `capture` frame. */
  name?: string
  /** The flags a `modifier` frame adds and removes, as in `i-s`. */
  flags?: string
  /** Whether a `lookaround` frame is negative. */
  negative?: boolean
  start: number
  end: number
}

/** The region a quantifier covers: its label, its optional bypass, its element and its loop back. */
export interface Loop {
  node: number
  kind: 'quantifier'
  label: string
  /** Smallest number of repetitions. */
  min: number
  /** Largest number of repetitions, `Infinity` when unbounded. */
  max: number
  lazy: boolean
  x: number
  y: number
  width: number
  height: number
  start: number
  end: number
}

/** A connector, as SVG path data. */
export interface Path {
  /** The node id the connector belongs to. */
  node: number
  kind: PathKind
  d: string
}

/** Positioned geometry for one pattern, in CSS px. */
export interface Diagram {
  width: number
  height: number
  boxes: readonly Box[]
  frames: readonly Frame[]
  loops: readonly Loop[]
  paths: readonly Path[]
  /** Where the rail enters the diagram. */
  entry: Point
  /** Where the rail leaves the diagram. */
  exit: Point
}

export interface LayoutOptions {
  /** Advance width of one character of the diagram's font, in CSS px. Defaults to Overpass Mono at 14px. */
  charWidth?: number
  /** Horizontal padding inside a box, in CSS px. */
  boxPadding?: number
  /** Horizontal distance between two boxes in a sequence, in CSS px. */
  gap?: number
  /** Height of a box, in CSS px. */
  boxHeight?: number
}
