import type { Box, Diagram } from './types'

import { escapeText } from './escape'
import { LABEL_BASELINE, LABEL_INSET } from './layout'
import { formatNumber } from './path'

/** Corner radius of a frame, in CSS px. */
const FRAME_RADIUS = 8
/** Radius of an entry or exit terminal, in CSS px. */
const TERMINAL_RADIUS = 3
/** Baseline offset from the vertical middle of a box, in CSS px, for text at 14px. */
const BOX_BASELINE = 4.8

/**
 * Render a diagram as a standalone SVG document.
 *
 * Every box, frame and connector carries a class name and a `data-node` attribute. Nothing sets a colour or a font, so the caller styles the diagram with CSS and gives it its accessible name.
 */
export function toSvg(diagram: Diagram): string {
  const width = formatNumber(diagram.width)
  const height = formatNumber(diagram.height)
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" class="railroad" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    '<g class="railroad-frames">',
  ]

  for (const frame of diagram.frames) {
    parts.push(
      `<rect class="railroad-frame railroad-frame-${frame.kind}" data-node="${frame.node}" x="${formatNumber(frame.x)}" y="${formatNumber(frame.y)}" width="${formatNumber(frame.width)}" height="${formatNumber(frame.height)}" rx="${FRAME_RADIUS}"/>`,
      `<text class="railroad-label railroad-label-${frame.kind}" data-node="${frame.node}" x="${formatNumber(frame.x + LABEL_INSET)}" y="${formatNumber(frame.y + LABEL_BASELINE)}">${escapeText(frame.label)}</text>`,
    )
  }

  parts.push('</g>', '<g class="railroad-paths">')
  for (const path of diagram.paths)
    parts.push(`<path class="railroad-path railroad-path-${path.kind}" data-node="${path.node}" d="${path.d}"/>`)
  parts.push('</g>', '<g class="railroad-boxes">')

  for (const box of diagram.boxes)
    parts.push(boxRect(box), boxLabel(box))

  parts.push('</g>', '<g class="railroad-loops">')
  for (const loop of diagram.loops)
    parts.push(`<text class="railroad-label railroad-label-quantifier" data-node="${loop.node}" x="${formatNumber(loop.x + loop.width / 2)}" y="${formatNumber(loop.y + LABEL_BASELINE)}" text-anchor="middle">${escapeText(loop.label)}</text>`)
  parts.push('</g>', '<g class="railroad-terminals">')

  for (const [kind, point] of [
    ['entry', diagram.entry],
    ['exit', diagram.exit],
  ] as const)
    parts.push(`<circle class="railroad-terminal railroad-terminal-${kind}" data-terminal="${kind}" cx="${formatNumber(point.x)}" cy="${formatNumber(point.y)}" r="${TERMINAL_RADIUS}"/>`)
  parts.push('</g>', '</svg>')

  return parts.join('\n')
}

function boxRect(box: Box): string {
  return `<rect class="railroad-box railroad-box-${box.kind}" data-node="${box.node}" x="${formatNumber(box.x)}" y="${formatNumber(box.y)}" width="${formatNumber(box.width)}" height="${formatNumber(box.height)}" rx="${formatNumber(box.height / 2)}"/>`
}

function boxLabel(box: Box): string {
  return `<text class="railroad-label railroad-label-${box.kind}" data-node="${box.node}" x="${formatNumber(box.x + box.width / 2)}" y="${formatNumber(box.y + box.height / 2 + BOX_BASELINE)}" text-anchor="middle" xml:space="preserve">${escapeText(box.label)}</text>`
}
