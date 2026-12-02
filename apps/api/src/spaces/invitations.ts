import { z } from "zod"

/**
 * Lowercased, trimmed, deduplicated in first-seen order. Invalid addresses are
 * kept (once) so the caller can report them per email instead of failing the
 * whole batch.
 */
export function normalizeEmails(emails: readonly string[]): string[] {
  return [...new Set(emails.map((email) => email.trim().toLowerCase()))].filter(
    (email) => email.length > 0
  )
}

const emailSchema = z.email()

export function isValidEmail(email: string) {
  return emailSchema.safeParse(email).success
}

export type InviteStatus =
  | "invited"
  | "already_member"
  | "already_invited"
  | "invalid"
  | "failed"

/**
 * Shows enough of an address for its owner to recognise it ("g•••@gmail.com")
 * without handing the full address to whoever holds the link.
 */
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@")
  if (at < 1) return "•••"
  return `${email.slice(0, 1)}•••${email.slice(at)}`
}
