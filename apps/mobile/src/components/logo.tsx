import { StyleSheet, View } from "react-native"

import { useTheme } from "@/theme/use-theme"

/**
 * "Agora": the day (a circle) cut by the now line. Drawn with views from the
 * web favicon's geometry (viewBox 100: circle r32 at 50,50; bar 64×5.5 at y55).
 */
export function Logo({ size = 40 }: { size?: number }) {
  const { colors } = useTheme()
  const u = size / 64
  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Müller Calendar"
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: size / 2, backgroundColor: colors.foreground },
        ]}
      />
      <View
        style={{
          position: "absolute",
          left: -18 * u,
          top: 37 * u,
          width: 64 * u,
          height: 5.5 * u,
          borderRadius: 2.75 * u,
          backgroundColor: colors.background,
        }}
      />
    </View>
  )
}
