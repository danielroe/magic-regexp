export type RGB = readonly [number, number, number]

export function parseHex(hex: string): RGB {
  const match = /^#([\da-f]{6})$/i.exec(hex)
  if (!match)
    throw new Error(`Expected a six-digit hex colour, got ${hex}`)
  const value = Number.parseInt(match[1]!, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

export function toHex(rgb: RGB): string {
  return `#${rgb.map(channel => Math.round(Math.min(255, Math.max(0, channel))).toString(16).padStart(2, '0')).join('')}`
}

function linear(channel: number): number {
  const c = channel / 255
  return c <= 0.04045
    ? c / 12.92
    : ((c + 0.055) / 1.055) ** 2.4
}

/** WCAG 2 relative luminance. */
export function luminance(colour: RGB | string): number {
  const [r, g, b] = typeof colour === 'string'
    ? parseHex(colour)
    : colour
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG 2 contrast ratio between two opaque colours. */
export function contrast(a: RGB | string, b: RGB | string): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Source-over compositing of `top` at `alpha` on an opaque `bottom`, in gamma-encoded sRGB as browsers blend. */
export function over(bottom: RGB | string, top: RGB | string, alpha: number): RGB {
  const b = typeof bottom === 'string'
    ? parseHex(bottom)
    : bottom
  const t = typeof top === 'string'
    ? parseHex(top)
    : top
  return [0, 1, 2].map(i => b[i]! * (1 - alpha) + t[i]! * alpha) as unknown as RGB
}

/** Linear interpolation in gamma-encoded sRGB, which is how `linear-gradient` interpolates by default. */
export function mix(a: RGB | string, b: RGB | string, t: number): RGB {
  return over(a, b, t)
}

/** OKLCH (lightness 0 to 1, chroma, hue in degrees) to sRGB, clamped to the gamut. */
export function oklch(l: number, c: number, h: number): RGB {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ]
  return rgb.map((v) => {
    const clamped = Math.min(1, Math.max(0, v))
    const encoded = clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * clamped ** (1 / 2.4) - 0.055
    return encoded * 255
  }) as unknown as RGB
}

/** sRGB to OKLCH, for nudging a colour along one axis. */
export function toOklch(colour: RGB | string): [number, number, number] {
  const [r, g, b] = (typeof colour === 'string'
    ? parseHex(colour)
    : colour).map(linear) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const hue = (Math.atan2(B, A) * 180) / Math.PI
  return [
    L,
    Math.hypot(A, B),
    hue < 0
      ? hue + 360
      : hue,
  ]
}
