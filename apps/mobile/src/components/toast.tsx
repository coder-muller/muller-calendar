import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { Pressable, StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  FadeOut,
  Keyframe,
  useReducedMotion,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Txt } from "@/components/txt"
import { radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

type Toast = {
  id: number
  message: string
  action?: { label: string; onPress: () => void }
}

type ShowToast = (toast: Omit<Toast, "id">) => void

const ToastContext = createContext<ShowToast>(() => {})

const VISIBLE_MS = 6000
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)
const rise = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 12 }, { scale: 0.97 }] },
  100: {
    opacity: 1,
    transform: [{ translateY: 0 }, { scale: 1 }],
    easing: EASE_OUT,
  },
}).duration(220)
const fade = new Keyframe({
  0: { opacity: 0 },
  100: { opacity: 1, easing: EASE_OUT },
}).duration(150)

export function useToast() {
  return use(ToastContext)
}

/**
 * One quiet pill above the tab bar ("Evento excluído · Desfazer"). It rises
 * in, stays 6 s (held while a finger is on it), and a new toast replaces the
 * old one at once instead of queueing behind it.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const reduced = useReducedMotion()
  const [toast, setToast] = useState<Toast | null>(null)
  const [held, setHeld] = useState(false)
  const nextId = useRef(0)

  const show = useCallback<ShowToast>((next) => {
    nextId.current += 1
    setToast({ ...next, id: nextId.current })
  }, [])

  useEffect(() => {
    if (!toast || held) return undefined
    const timer = setTimeout(() => setToast(null), VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [toast, held])

  const value = useMemo(() => show, [show])

  return (
    <ToastContext value={value}>
      {children}
      <View
        pointerEvents="box-none"
        style={[styles.layer, { bottom: insets.bottom + 72 }]}
      >
        {toast ? (
          <Animated.View
            key={toast.id}
            entering={reduced ? fade : rise}
            exiting={FadeOut.duration(140)}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            <Pressable
              onPressIn={() => setHeld(true)}
              onPressOut={() => setHeld(false)}
              // The message and the action are read (and reached) separately.
              accessible={false}
              style={[styles.pill, { backgroundColor: colors.primary }]}
            >
              <Txt
                variant="subhead"
                tone="inverse"
                numberOfLines={2}
                style={styles.message}
              >
                {toast.message}
              </Txt>
              {toast.action ? (
                <Pressable
                  hitSlop={10}
                  accessibilityRole="button"
                  onPress={() => {
                    toast.action?.onPress()
                    setToast(null)
                  }}
                >
                  <Txt variant="subhead" tone="inverse" style={styles.action}>
                    {toast.action.label}
                  </Txt>
                </Pressable>
              ) : null}
            </Pressable>
          </Animated.View>
        ) : null}
      </View>
    </ToastContext>
  )
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingLeft: 18,
    paddingRight: 16,
    paddingVertical: 12,
    borderRadius: radius.sheet,
    borderCurve: "continuous",
    maxWidth: 420,
  },
  message: { flexShrink: 1 },
  action: { textDecorationLine: "underline" },
})
