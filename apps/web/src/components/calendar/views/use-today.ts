import { useEffect, useState } from "react"

import { addDays, startOfDay } from "@/lib/calendar/dates"

/** Local midnight of today, read outside render so components stay pure. */
export function currentDay(): Date {
  return startOfDay(new Date())
}

/** Local midnight of today; ticks over when the day changes while the app is open. */
export function useToday(): Date {
  const [today, setToday] = useState(currentDay)

  useEffect(() => {
    let timer = 0
    const schedule = () => {
      const now = new Date()
      const untilTomorrow =
        addDays(startOfDay(now), 1).getTime() - now.getTime()
      timer = window.setTimeout(() => {
        setToday(currentDay())
        schedule()
      }, untilTomorrow + 1000)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [])

  return today
}
