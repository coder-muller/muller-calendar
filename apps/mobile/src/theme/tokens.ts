import type { CalendarColor } from "api/calendar-shared"

/**
 * The web app's tokens (packages/ui globals.css, oklch) converted to sRGB hex:
 * zero-chroma greys, ink as the only emphasis, colour only in event data.
 */
const light = {
  background: "#fafafa",
  card: "#ffffff",
  foreground: "#171717",
  muted: "#f2f2f2",
  mutedForeground: "#666666",
  border: "#ebebeb",
  input: "#e5e5e5",
  ring: "#a1a1a1",
  primary: "#171717",
  primaryForeground: "#fafafa",
  destructive: "#e7000b",
  now: "#d2736c",
}

type Palette = typeof light

const dark: Palette = {
  background: "#080808",
  card: "#101010",
  foreground: "#ededed",
  muted: "#222222",
  mutedForeground: "#a1a1a1",
  border: "#262626",
  input: "#353535",
  ring: "#737373",
  primary: "#ededed",
  primaryForeground: "#171717",
  destructive: "#ff6467",
  now: "#e88f87",
}

export const palettes = { light, dark }
export type ColorScheme = keyof typeof palettes

type EventSet = Record<CalendarColor, string>

/** Soft (default) and vivid event colours per theme, with their tint alpha. */
export const eventColors: Record<
  "soft" | "vivid",
  Record<ColorScheme, { colors: EventSet; tint: number }>
> = {
  soft: {
    light: {
      tint: 0.2,
      colors: {
        blue: "#89afd6",
        teal: "#73b9bc",
        green: "#8cb894",
        amber: "#c6a670",
        orange: "#d59c7d",
        rose: "#d3999d",
        lilac: "#b1a1d1",
        stone: "#b3a99e",
      },
    },
    dark: {
      tint: 0.18,
      colors: {
        blue: "#92b5d9",
        teal: "#7fbec1",
        green: "#94bd9c",
        amber: "#caac7a",
        orange: "#d9a486",
        rose: "#d7a1a4",
        lilac: "#b7a8d5",
        stone: "#baafa4",
      },
    },
  },
  vivid: {
    light: {
      tint: 0.3,
      colors: {
        blue: "#3e96ea",
        teal: "#20acb3",
        green: "#45b164",
        amber: "#e2a520",
        orange: "#e7792f",
        rose: "#e66575",
        lilac: "#a17adf",
        stone: "#9e8f7f",
      },
    },
    dark: {
      tint: 0.26,
      colors: {
        blue: "#60aaf3",
        teal: "#4fbec4",
        green: "#62c37a",
        amber: "#edb345",
        orange: "#f08e54",
        rose: "#f2808b",
        lilac: "#b191ea",
        stone: "#b1a291",
      },
    },
  },
}

/** Static instances of Funnel (see assets/fonts), named by PostScript name. */
export const fonts = {
  sans: "FunnelSans-Regular",
  sansMedium: "FunnelSans-Medium",
  sansSemibold: "FunnelSans-SemiBold",
  display: "FunnelDisplay-Medium",
  displaySemibold: "FunnelDisplay-SemiBold",
} as const

/** 10px like the web; larger surfaces scale from it. */
export const radius = { sm: 6, md: 8, lg: 10, xl: 14, sheet: 24 } as const

/** `#rrggbb` with an alpha, for tinted event surfaces. */
export function withAlpha(hex: string, alpha: number): string {
  const value = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
  return `${hex}${value.toString(16).padStart(2, "0")}`
}

export type { Palette }
