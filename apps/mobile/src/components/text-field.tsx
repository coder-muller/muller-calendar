import { forwardRef, useState, type ReactNode } from "react"
import {
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from "react-native"

import { Txt } from "@/components/txt"
import { fonts, radius } from "@/theme/tokens"
import { MAX_TEXT_SCALE } from "@/theme/use-text-scale"
import { useTheme } from "@/theme/use-theme"

type Props = TextInputProps & {
  label: string
  /** Hidden visually but still read by VoiceOver. */
  hideLabel?: boolean
  error?: string | undefined
  /** Right of the label, e.g. "Esqueci a senha". */
  labelAction?: ReactNode
}

/**
 * A labelled input. 17 pt text (iOS never zooms a field, but smaller text
 * reads as a web form), a 50 pt target, and the error under it, announced.
 */
export const TextField = forwardRef<TextInputInstance, Props>(
  function TextField(
    { label, hideLabel, error, labelAction, style, onFocus, onBlur, ...rest },
    ref
  ) {
    const { colors } = useTheme()
    const [focused, setFocused] = useState(false)

    return (
      <View style={styles.wrap}>
        {hideLabel ? null : (
          <View style={styles.labelRow}>
            <Txt variant="footnote" tone="muted">
              {label}
            </Txt>
            {labelAction}
          </View>
        )}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error}
          placeholderTextColor={colors.ring}
          selectionColor={colors.foreground}
          cursorColor={colors.foreground}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          onFocus={(event) => {
            setFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            onBlur?.(event)
          }}
          {...rest}
          style={[
            styles.input,
            {
              color: colors.foreground,
              backgroundColor: colors.card,
              borderColor: error
                ? colors.destructive
                : focused
                  ? colors.ring
                  : colors.input,
            },
            style,
          ]}
        />
        {error ? (
          <Txt
            variant="footnote"
            tone="destructive"
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            {error}
          </Txt>
        ) : null}
      </View>
    )
  }
)

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    borderWidth: 1,
    fontFamily: fonts.sans,
    fontSize: 17,
  },
})
