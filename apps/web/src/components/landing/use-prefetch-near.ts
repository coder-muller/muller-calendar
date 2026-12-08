import { useEffect, type RefObject } from "react"

/**
 * Keeps a section's lazy code coming. The landing has no data request to
 * compete with, so it asks for the code right after first paint (two frames,
 * so the paint is not delayed), not at the 1 s first-screen gate. It asks
 * again when `ref` comes within ~1.5 screens of the viewport and when the
 * network comes back, so a failed fetch is retried (`preload` is a no-op once
 * the code is there or on its way).
 */
export function usePrefetchNear(
  ref: RefObject<HTMLElement | null>,
  preload: () => void
) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(preload, 0)
    })
    window.addEventListener("online", preload)

    const node = ref.current
    const observer = node
      ? new IntersectionObserver(
          ([entry]) => {
            if (entry?.isIntersecting) preload()
          },
          { rootMargin: "1500px 0px" }
        )
      : null
    if (node) observer?.observe(node)

    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      window.removeEventListener("online", preload)
      observer?.disconnect()
    }
  }, [ref, preload])
}
