import { SymbolView, type SFSymbol } from "expo-symbols"
import {
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import Animated from "react-native-reanimated"

import { useTheme } from "@/theme/use-theme"

/** A round SF Symbol button: 36 pt visual, 44 pt target, scale on press. */
export function IconButton({
  symbol,
  label,
  onPress,
  variant = "tinted",
  disabled,
  style,
}: {
  symbol: SFSymbol
  label: string
  onPress: () => void
  variant?: "tinted" | "filled" | "plain"
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const background =
    variant === "filled"
      ? colors.primary
      : variant === "tinted"
        ? colors.muted
        : "transparent"
  const tint =
    variant === "filled" ? colors.primaryForeground : colors.foreground

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={style}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.base,
            {
              backgroundColor: background,
              opacity: disabled ? 0.4 : 1,
              transform: [{ scale: pressed ? 0.94 : 1 }],
              transitionProperty: "transform",
              transitionDuration: 120,
              transitionTimingFunction: "ease-out",
            },
          ]}
        >
          <SymbolView
            name={symbol}
            size={17}
            weight="semibold"
            tintColor={tint}
          />
        </Animated.View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
})
