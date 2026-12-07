import { useEffect, useState, type RefObject } from "react"

/**
 * True once the element has been at least `share` visible. Fires one time:
 * the demos use it to play their short explanation once per visit.
 */
export function useSeenOnce(
  ref: RefObject<HTMLElement | null>,
  share = 0.5
): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node || seen) return undefined
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setSeen(true)
          observer.disconnect()
        }
      },
      { threshold: share }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref, seen, share])
  return seen
}

/**
 * True from the visitor's first press, key or focus inside the element: an
 * autoplay stops for good the moment someone takes the controls.
 */
export function useTouched(ref: RefObject<HTMLElement | null>): boolean {
  const [touched, setTouched] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node || touched) return undefined
    const mark = () => setTouched(true)
    node.addEventListener("pointerdown", mark)
    node.addEventListener("keydown", mark)
    node.addEventListener("focusin", mark)
    return () => {
      node.removeEventListener("pointerdown", mark)
      node.removeEventListener("keydown", mark)
      node.removeEventListener("focusin", mark)
    }
  }, [ref, touched])
  return touched
}
