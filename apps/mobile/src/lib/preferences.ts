import { useCallback, useState } from "react"
import { createMMKV } from "react-native-mmkv"

/** Small per-device choices (no personal data): plain MMKV, no encryption needed. */
const prefs = createMMKV({ id: "preferences" })

/**
 * A remembered UI choice, e.g. the day panel's Lista/Horas. `parse` turns
 * the stored text back into a value, or undefined when it is no longer one
 * (an option removed in an update), so a stale choice falls back.
 */
export function usePreference<T extends string>(
  key: string,
  fallback: T,
  parse: (stored: string) => T | undefined
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const stored = prefs.getString(key)
    return (stored === undefined ? undefined : parse(stored)) ?? fallback
  })
  const set = useCallback(
    (next: T) => {
      prefs.set(key, next)
      setValue(next)
    },
    [key]
  )
  return [value, set]
}
