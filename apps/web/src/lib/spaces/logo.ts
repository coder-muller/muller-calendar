/** A fresh DiceBear squircle: the default logo of a new space, and "Sortear". */
export function randomSpaceLogo(): string {
  return `https://api.dicebear.com/10.x/squircles/svg?seed=${crypto.randomUUID()}`
}

/** Up to two initials, for when there is no image (or it fails to load). */
export function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = words[0]
  if (!first) return "?"

  const initials =
    words.length === 1
      ? Array.from(first).slice(0, 2).join("")
      : `${Array.from(first)[0] ?? ""}${Array.from(words.at(-1) ?? "")[0] ?? ""}`

  return initials.toLocaleUpperCase("pt-BR")
}
