import { useEffect, useState } from "react"

/**
 * The id of the section being read: the first one (in document order) that
 * touches a band just under the sticky bar. An IntersectionObserver tracks
 * which sections touch the band; a passive, frame-throttled scroll listener
 * only re-checks "reached the bottom", so a short last section can become
 * current. Sections are looked up inside `[data-doc="<doc>"]`, because two
 * documents crossfading briefly share section ids (e.g. `alteracoes`).
 */
export function useScrollSpy(doc: string, ids: readonly string[]) {
  const key = `${doc}|${ids.join("|")}`
  const first = ids[0] ?? null
  // Remembers which document the id belongs to, so a switch starts at the top
  // without resetting state inside the effect.
  const [spy, setSpy] = useState<{ key: string; id: string | null }>({
    key,
    id: first,
  })

  useEffect(() => {
    const list = key.split("|").slice(1)
    const visible = new Set<string>()

    const compute = () => {
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2
      const found = atBottom
        ? list[list.length - 1]
        : list.find((id) => visible.has(id))
      if (found) {
        setSpy((prev) =>
          prev.key === key && prev.id === found ? prev : { key, id: found }
        )
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id)
          else visible.delete(entry.target.id)
        }
        compute()
      },
      { rootMargin: "-88px 0px -60% 0px" }
    )
    for (const id of list) {
      const el = document.querySelector(`[data-doc="${doc}"] [id="${id}"]`)
      if (el) observer.observe(el)
    }

    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        compute()
      })
    }
    window.addEventListener("scroll", onScroll, { passive: true })

    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [doc, key])

  return spy.key === key ? spy.id : first
}
