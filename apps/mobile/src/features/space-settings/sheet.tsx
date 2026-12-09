import { router } from "expo-router"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import { IconButton } from "@/components/icon-button"
import { Txt } from "@/components/txt"
import { useTheme } from "@/theme/use-theme"

/**
 * The body of a form sheet: a title with a close button, then the form.
 * `scroll` for the tall sheets (the keyboard never covers the field being
 * typed in); otherwise the sheet fits its content.
 */
export function SheetFrame({
  title,
  scroll = false,
  busy = false,
  children,
}: {
  title: string
  scroll?: boolean
  /** A request in flight cannot be dismissed with the button. */
  busy?: boolean
  children: ReactNode
}) {
  const { colors } = useTheme()
  const header = (
    <View style={styles.header}>
      <Txt variant="title" accessibilityRole="header" style={styles.title}>
        {title}
      </Txt>
      <IconButton
        symbol="xmark"
        label="Fechar"
        disabled={busy}
        onPress={() => router.back()}
      />
    </View>
  )

  if (!scroll) {
    return (
      <View style={[styles.body, { backgroundColor: colors.background }]}>
        {header}
        {children}
      </View>
    )
  }

  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.body}
    >
      {header}
      {children}
    </KeyboardAwareScrollView>
  )
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32, gap: 20 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1 },
})
