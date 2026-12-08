import { useEffect, type RefObject } from "react"

/**
 * Calls `preload` once when `ref` comes within ~1.5 screens of the viewport,
 * so a visitor who scrolls finds the section's lazy code already there. The
 * lazy parts also load on their own once the first screen is ready; this only
 * covers a visitor who scrolls before that.
 */
export function usePrefetchNear(
  ref: RefObject<HTMLElement | null>,
  preload: () => void
) {
  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        preload()
        observer.disconnect()
      },
      { rootMargin: "1500px 0px" }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref, preload])
}
