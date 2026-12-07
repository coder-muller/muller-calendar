import { useReducedMotion } from "motion/react"
import { useEffect, useState, type RefObject } from "react"

/**
 * Whether a looping illustration should be playing: on screen, tab visible,
 * and the visitor hasn't asked for reduced motion. Loops that run while
 * nobody can see them only burn battery.
 */
/** How much of an illustration must be on screen for it to play. */
const SHARE = 0.35

export function usePlaying(ref: RefObject<HTMLElement | null>): boolean {
  const reduce = useReducedMotion() ?? false
  const [visible, setVisible] = useState(false)
  const [shown, setShown] = useState(
    () => typeof document === "undefined" || !document.hidden
  )

  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const observer = new IntersectionObserver(
      // A threshold only says when to call back; the ratio says how much shows.
      ([entry]) =>
        setVisible(
          (entry?.isIntersecting ?? false) &&
            (entry?.intersectionRatio ?? 0) >= SHARE - 0.01
        ),
      { threshold: [0, SHARE] }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref])

  useEffect(() => {
    const onChange = () => setShown(!document.hidden)
    document.addEventListener("visibilitychange", onChange)
    return () => document.removeEventListener("visibilitychange", onChange)
  }, [])

  return visible && shown && !reduce
}

/**
 * A step counter for a looping illustration: advances through `durations`
 * (ms each step lasts) while `playing`, wrapping to 0, and holds where it is
 * when paused. Steps, not timestamps, so a paused loop resumes cleanly.
 */
export function useSteps(
  playing: boolean,
  durations: readonly number[]
): number {
  const [step, setStep] = useState(0)
  const duration = durations[step] ?? 1000

  useEffect(() => {
    if (!playing) return undefined
    const timer = setTimeout(
      () => setStep((current) => (current + 1) % durations.length),
      duration
    )
    return () => clearTimeout(timer)
    // `step` re-arms the timer after every step, even when two steps share
    // a duration.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [playing, step, duration, durations.length])

  return step
}
