import type { CalendarColor } from "api/calendar-shared"

/**
 * The calendar colours as printable sRGB. They are the `--event-*` pastels of
 * globals.css (oklch 0.74 lightness, the app's soft palette) converted once,
 * plus a deeper tone of the same hue for small marks (dots, ticks, link text)
 * that would vanish on white paper at the pastel lightness.
 */
export type CalendarShade = {
  /** The soft pastel: fills and tints. */
  soft: string
  /** The same hue at oklch 0.62: dots and ticks that must print. */
  ink: string
}

export const CALENDAR_SHADES: Record<CalendarColor, CalendarShade> = {
  blue: { soft: "#89afd6", ink: "#528ac3" },
  teal: { soft: "#73b9bc", ink: "#03999f" },
  green: { soft: "#8cb894", ink: "#549864" },
  amber: { soft: "#c6a670", ink: "#ac7d1b" },
  orange: { soft: "#d59c7d", ink: "#bf6e3e" },
  rose: { soft: "#d3999d", ink: "#bd6a72" },
  lilac: { soft: "#b1a1d1", ink: "#9077bc" },
  stone: { soft: "#b3a99e", ink: "#928373" },
}

/** "#rrggbb" to 0..1 channels. */
export function hexToUnit(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}

/** The greys and link blue every printed format shares, as "#rrggbb". */
export const PRINT = {
  ink: "#111111",
  body: "#3d3d3d",
  muted: "#6b6b6b",
  faint: "#8f8f8f",
  hair: "#e5e5e5",
  band: "#f6f6f6",
  bandStrong: "#eeeeee",
  link: "#2f5f9a",
} as const

/** "#2f5f9a" as "2F5F9A", the form docx and xlsx (after an alpha) want. */
export function bareHex(hex: string): string {
  return hex.slice(1).toUpperCase()
}
