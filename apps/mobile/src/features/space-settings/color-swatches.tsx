import { CALENDAR_COLORS, type CalendarColor } from "api/calendar-shared"
import { SymbolView } from "expo-symbols"
import { Pressable, StyleSheet, View } from "react-native"

import { useEventPalette } from "@/features/calendar/api"
import { useTheme } from "@/theme/use-theme"

const COLOR_LABEL: Record<CalendarColor, string> = {
  blue: "Azul",
  teal: "Turquesa",
  green: "Verde",
  amber: "Âmbar",
  orange: "Laranja",
  rose: "Rosa",
  lilac: "Lilás",
  stone: "Areia",
}

/** The eight calendar colours in the space's palette; the chosen one is checked. */
export function ColorSwatches({
  value,
  onChange,
  disabled,
}: {
  value: CalendarColor
  onChange: (color: CalendarColor) => void
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const colorOf = useEventPalette()
  return (
    <View
      style={styles.row}
      accessibilityRole="radiogroup"
      accessibilityLabel="Cor"
    >
      {CALENDAR_COLORS.map((color) => {
        const selected = color === value
        return (
          <Pressable
            key={color}
            onPress={() => onChange(color)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityLabel={COLOR_LABEL[color]}
            accessibilityState={{
              checked: selected,
              disabled: Boolean(disabled),
            }}
            hitSlop={4}
            style={[
              styles.ring,
              { borderColor: selected ? colors.foreground : "transparent" },
              disabled ? styles.dim : null,
            ]}
          >
            <View
              style={[
                styles.swatch,
                { backgroundColor: colorOf({ color }).solid },
              ]}
            >
              {selected ? (
                <SymbolView
                  name="checkmark"
                  size={14}
                  weight="bold"
                  tintColor="#171717"
                />
              ) : null}
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  ring: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  swatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  dim: { opacity: 0.5 },
})
