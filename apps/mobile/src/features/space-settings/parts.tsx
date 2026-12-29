import type { CalendarColor } from "api/calendar-shared"
import { ActivityIndicator, StyleSheet, View } from "react-native"

import { Button } from "@/components/button"
import { Txt } from "@/components/txt"
import { useEventPalette } from "@/features/calendar/api"
import { fonts } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

/** The first letter of the first and last words: "Ana Souza" → "AS". */
function initialsOf(name: string, max: number): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters =
    words.length > 1 && max > 1
      ? [words[0]?.[0], words.at(-1)?.[0]]
      : [words[0]?.[0]]
  return letters.join("").toLocaleUpperCase("pt-BR") || "?"
}

/**
 * A person (round) or a space (a rounded square, its logo's place) as
 * initials on a quiet tile. Decorative: the name next to it is what is read.
 */
export function Initials({
  name,
  size = 36,
  shape = "round",
}: {
  name: string
  size?: number
  shape?: "round" | "square"
}) {
  const { colors } = useTheme()
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: shape === "round" ? size / 2 : size * 0.26,
          backgroundColor: shape === "round" ? colors.muted : colors.primary,
        },
      ]}
    >
      <Txt
        allowFontScaling={false}
        style={{
          fontFamily: fonts.displaySemibold,
          fontSize: size * (shape === "round" ? 0.38 : 0.44),
          lineHeight: size * 0.6,
          color:
            shape === "round" ? colors.foreground : colors.primaryForeground,
        }}
      >
        {initialsOf(name, shape === "round" ? 2 : 1)}
      </Txt>
    </View>
  )
}

/** A calendar's colour in the space's palette: the only colour on these screens. */
export function CalendarDot({
  color,
  size = 12,
}: {
  color: CalendarColor
  size?: number
}) {
  const colorOf = useEventPalette()
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colorOf({ color }).solid,
      }}
    />
  )
}

/** Loading, or a failed load with a retry: the body of a screen without data yet. */
export function LoadState({
  error,
  message,
  onRetry,
}: {
  error: boolean
  message: string
  onRetry: () => void
}) {
  const { colors } = useTheme()
  if (!error) {
    return (
      <View style={styles.state}>
        <ActivityIndicator color={colors.mutedForeground} />
      </View>
    )
  }
  return (
    <View style={styles.state} accessibilityRole="alert">
      <Txt variant="headline" style={styles.center}>
        {message}
      </Txt>
      <Txt variant="subhead" tone="muted" style={styles.center}>
        Verifique sua conexão e tente de novo.
      </Txt>
      <Button variant="secondary" size="sm" onPress={onRetry}>
        Tentar de novo
      </Button>
    </View>
  )
}

/** An error under a section, announced. */
export function InlineError({
  message,
}: {
  message: string | null | undefined
}) {
  if (!message) return null
  return (
    <Txt variant="footnote" tone="destructive" accessibilityRole="alert">
      {message}
    </Txt>
  )
}

export const screenStyles = StyleSheet.create({
  /** A grouped list screen under a native header. */
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 48,
    gap: 28,
  },
})

const styles = StyleSheet.create({
  tile: {
    alignItems: "center",
    justifyContent: "center",
    borderCurve: "continuous",
  },
  state: {
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 64,
    paddingHorizontal: 24,
  },
  center: { textAlign: "center" },
})
