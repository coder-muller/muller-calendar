import { Text, type TextProps, type TextStyle } from "react-native"

import { fonts } from "@/theme/tokens"
import { MAX_TEXT_SCALE } from "@/theme/use-text-scale"
import { useTheme } from "@/theme/use-theme"

type Variant =
  | "largeTitle"
  | "title"
  | "headline"
  | "body"
  | "bodyMedium"
  | "callout"
  | "subhead"
  | "footnote"
  | "caption"
  | "number"

/**
 * The iOS type ramp (sizes and leading of Dynamic Type's "Large" default) in
 * Funnel: Display for titles and big figures, Sans for everything else.
 * Dynamic Type still applies: sizes scale with the system setting.
 */
const VARIANTS: Record<Variant, TextStyle> = {
  largeTitle: {
    fontFamily: fonts.displaySemibold,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.4,
  },
  title: {
    fontFamily: fonts.displaySemibold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.2,
  },
  headline: { fontFamily: fonts.sansSemibold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.sans, fontSize: 17, lineHeight: 22 },
  bodyMedium: { fontFamily: fonts.sansMedium, fontSize: 17, lineHeight: 22 },
  callout: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 21 },
  subhead: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 20 },
  footnote: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.sansMedium, fontSize: 12, lineHeight: 16 },
  number: {
    fontFamily: fonts.sansMedium,
    fontSize: 15,
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
  },
}

type Props = TextProps & {
  variant?: Variant
  tone?: "default" | "muted" | "inverse" | "destructive"
  /** Times and counts: digits keep one width so columns never shift. */
  tabular?: boolean
}

export function Txt({
  variant = "body",
  tone = "default",
  tabular,
  style,
  ...rest
}: Props) {
  const { colors } = useTheme()
  const color =
    tone === "muted"
      ? colors.mutedForeground
      : tone === "inverse"
        ? colors.primaryForeground
        : tone === "destructive"
          ? colors.destructive
          : colors.foreground

  return (
    <Text
      maxFontSizeMultiplier={MAX_TEXT_SCALE}
      {...rest}
      style={[
        VARIANTS[variant],
        { color },
        tabular ? { fontVariant: ["tabular-nums"] } : null,
        style,
      ]}
    />
  )
}
