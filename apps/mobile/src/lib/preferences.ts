import { useCallback, useState } from "react"
import { createMMKV } from "react-native-mmkv"

/** Small per-device choices (no personal data): plain MMKV, no encryption needed. */
const prefs = createMMKV({ id: "preferences" })

/** A remembered UI choice, e.g. the day panel's Lista/Horas. */
export function usePreference<T extends string>(
  key: string,
  fallback: T,
  allowed: readonly T[]
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const stored = prefs.getString(key)
    return allowed.find((option) => option === stored) ?? fallback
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
