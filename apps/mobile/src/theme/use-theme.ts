import { useColorScheme } from "react-native"

import { palettes, type ColorScheme, type Palette } from "./tokens"

export type Theme = { scheme: ColorScheme; colors: Palette }

const themes: Record<ColorScheme, Theme> = {
  light: { scheme: "light", colors: palettes.light },
  dark: { scheme: "dark", colors: palettes.dark },
}

/** Follows the system appearance; one stable object per scheme. */
export function useTheme(): Theme {
  return themes[useColorScheme() === "dark" ? "dark" : "light"]
}
