import { OTP_LENGTH } from "api/auth-constants"
import { useRef } from "react"
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from "react-native"

import { Txt } from "@/components/txt"
import { fonts, radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

/**
 * One real input (so iOS offers the code from Mail or Messages above the
 * keyboard) drawn as six boxes. Filling the last digit submits.
 */
export function OtpField({
  value,
  onChange,
  onComplete,
  error,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  onComplete: (value: string) => void
  error?: string | undefined
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const input = useRef<TextInputInstance>(null)
  const active = Math.min(value.length, OTP_LENGTH - 1)

  return (
    <View style={styles.wrap}>
      <Pressable
        style={styles.boxes}
        onPress={() => input.current?.focus()}
        accessible={false}
      >
        {Array.from({ length: OTP_LENGTH }, (_, index) => {
          const digit = value[index] ?? ""
          const current = index === active && !disabled
          return (
            <View
              key={index}
              style={[
                styles.box,
                {
                  backgroundColor: colors.card,
                  borderColor: error
                    ? colors.destructive
                    : current
                      ? colors.foreground
                      : colors.input,
                },
              ]}
            >
              <Txt style={styles.digit}>{digit}</Txt>
            </View>
          )
        })}
      </Pressable>
      <TextInput
        ref={input}
        value={value}
        autoFocus
        editable={!disabled}
        onChangeText={(text) => {
          const digits = text.replace(/\D/g, "").slice(0, OTP_LENGTH)
          onChange(digits)
          if (digits.length === OTP_LENGTH) onComplete(digits)
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={OTP_LENGTH}
        accessibilityLabel={`Código de ${OTP_LENGTH} dígitos`}
        accessibilityHint={error}
        caretHidden
        style={styles.hidden}
      />
      {error ? (
        <Txt
          variant="footnote"
          tone="destructive"
          accessibilityRole="alert"
          style={styles.error}
        >
          {error}
        </Txt>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 10, alignItems: "center" },
  boxes: { flexDirection: "row", gap: 8 },
  box: {
    width: 46,
    height: 56,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  digit: {
    fontFamily: fonts.displaySemibold,
    fontSize: 26,
    lineHeight: 32,
    fontVariant: ["tabular-nums"],
  },
  // Kept in the tree (and focusable) but invisible: the boxes are its face.
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
  error: { textAlign: "center" },
})
