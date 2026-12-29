import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"
import Animated, {
  Easing,
  FadeOut,
  Keyframe,
  useReducedMotion,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Logo } from "@/components/logo"
import { Txt } from "@/components/txt"
import { useTheme } from "@/theme/use-theme"

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)

/** Forward steps arrive from the right, back steps from the left: 12 pt, 220 ms. */
const enterFrom = (direction: 1 | -1) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateX: 12 * direction }] },
    100: { opacity: 1, transform: [{ translateX: 0 }], easing: EASE_OUT },
  }).duration(220)

const fadeIn = new Keyframe({
  0: { opacity: 0 },
  100: { opacity: 1, easing: EASE_OUT },
}).duration(150)

/**
 * The frame of every signed-out screen: mark, title, one step at a time.
 * A step swap is one gesture: the old step fades out (120 ms) while the new
 * one slides in from the side the person is heading to. Under reduced
 * motion it is a plain cross-fade.
 */
export function AuthScreen({
  stepKey,
  direction = 1,
  title,
  subtitle,
  children,
  footer,
}: {
  stepKey: string
  direction?: 1 | -1
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const reduced = useReducedMotion()

  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 24 },
      ]}
    >
      <Animated.View
        key={stepKey}
        entering={reduced ? fadeIn : enterFrom(direction)}
        exiting={FadeOut.duration(120)}
        style={styles.step}
      >
        <View style={styles.head}>
          <Logo size={36} />
          <Txt variant="largeTitle" accessibilityRole="header">
            {title}
          </Txt>
          {subtitle ? (
            typeof subtitle === "string" ? (
              <Txt variant="callout" tone="muted">
                {subtitle}
              </Txt>
            ) : (
              subtitle
            )
          ) : null}
        </View>
        {children}
      </Animated.View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </KeyboardAwareScrollView>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 24 },
  step: { gap: 28 },
  head: { gap: 10 },
  footer: { marginTop: "auto", paddingTop: 32, alignItems: "center" },
})
