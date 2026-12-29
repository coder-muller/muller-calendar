import { useEffect, useState } from "react"
import { AppState } from "react-native"

const readNow = () => new Date()

/**
 * The current time, ticking on each minute boundary (not every 60 s from
 * mount), and refreshed when the app comes back to the foreground, so the
 * now line and "today" are right after a night in the background.
 */
export function useNow(): Date {
  const [now, setNow] = useState(readNow)
  useEffect(() => {
    const tick = () => setNow(readNow())
    let interval: ReturnType<typeof setInterval> | undefined
    const first = setTimeout(
      () => {
        tick()
        interval = setInterval(tick, 60_000)
      },
      60_000 - (Date.now() % 60_000)
    )
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") tick()
    })
    return () => {
      clearTimeout(first)
      if (interval) clearInterval(interval)
      subscription.remove()
    }
  }, [])
  return now
}
