import {
  PASSWORD_DIGIT,
  PASSWORD_MIN_LENGTH,
  PASSWORD_UPPERCASE,
} from "api/auth-constants"
import { SymbolView } from "expo-symbols"
import { StyleSheet, View } from "react-native"

import { Txt } from "@/components/txt"
import { useTheme } from "@/theme/use-theme"

/** Exactly the rules the server enforces, ticked live as the person types. */
export function PasswordRules({ password }: { password: string }) {
  const { colors } = useTheme()
  const rules = [
    {
      label: `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres`,
      met: password.length >= PASSWORD_MIN_LENGTH,
    },
    { label: "Uma letra maiúscula", met: PASSWORD_UPPERCASE.test(password) },
    { label: "Um número", met: PASSWORD_DIGIT.test(password) },
  ]

  return (
    <View style={styles.list} accessibilityLabel="Requisitos da senha">
      {rules.map(({ label, met }) => (
        <View
          key={label}
          style={styles.row}
          accessible
          accessibilityLabel={`${label}: ${met ? "ok" : "falta"}`}
        >
          <SymbolView
            name={met ? "checkmark.circle.fill" : "circle"}
            size={14}
            tintColor={met ? colors.foreground : colors.ring}
          />
          <Txt variant="footnote" tone={met ? "default" : "muted"}>
            {label}
          </Txt>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
})
