import type { ReactNode } from "react"
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import Animated from "react-native-reanimated"

import { Txt } from "@/components/txt"
import { radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

type Variant = "primary" | "secondary" | "ghost" | "destructive"

type Props = Omit<PressableProps, "children" | "style"> & {
  children: ReactNode
  variant?: Variant
  pending?: boolean
  size?: "md" | "sm"
  style?: StyleProp<ViewStyle>
}

/**
 * Feedback on press-in (scale 0.97 in 120 ms, a Reanimated CSS transition on
 * the UI thread), commit on release. `pending` keeps the width and swaps the
 * label for a spinner, so nothing jumps.
 */
export function Button({
  children,
  variant = "primary",
  pending = false,
  disabled,
  size = "md",
  style,
  ...rest
}: Props) {
  const { colors } = useTheme()
  const inert = disabled || pending
  const surface: ViewStyle =
    variant === "primary"
      ? { backgroundColor: colors.primary }
      : variant === "secondary"
        ? {
            backgroundColor: colors.card,
            borderWidth: StyleSheet.hairlineWidth * 2,
            borderColor: colors.input,
          }
        : variant === "destructive"
          ? { backgroundColor: colors.destructive }
          : { backgroundColor: "transparent" }
  const textColor =
    variant === "primary"
      ? colors.primaryForeground
      : variant === "destructive"
        ? "#ffffff"
        : colors.foreground

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inert, busy: pending }}
      disabled={inert}
      hitSlop={size === "sm" ? 8 : 0}
      pressRetentionOffset={16}
      {...rest}
      style={style}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.base,
            size === "sm" ? styles.sm : styles.md,
            surface,
            {
              opacity: disabled && !pending ? 0.5 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
              transitionProperty: "transform",
              transitionDuration: 120,
              transitionTimingFunction: "ease-out",
            },
          ]}
        >
          {pending ? (
            <ActivityIndicator color={textColor} />
          ) : typeof children === "string" ? (
            <Txt
              variant={size === "sm" ? "subhead" : "bodyMedium"}
              style={{ color: textColor }}
              numberOfLines={1}
            >
              {children}
            </Txt>
          ) : (
            children
          )}
        </Animated.View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    borderRadius: radius.lg,
    borderCurve: "continuous",
  },
  md: { minHeight: 50, paddingHorizontal: 18 },
  sm: { minHeight: 36, paddingHorizontal: 12 },
})
