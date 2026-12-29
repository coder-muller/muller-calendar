import { randomLogoSeed, spaceLogoUrl } from "api/spaces-shared"

/** Shown when a space was created but the picture chosen for it did not go up. */
export const LOGO_NOT_SENT = "Espaço criado, mas o logo não foi enviado"
export const LOGO_NOT_SENT_HINT = "Você pode enviar de novo em Configurações."

/** A fresh logo in the shared style: a new space's default, and "Sortear logo". */
export function randomSpaceLogo(): string {
  return spaceLogoUrl(randomLogoSeed())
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
