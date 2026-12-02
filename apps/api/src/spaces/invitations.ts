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

const INVITE_RESEND_COOLDOWN_SECONDS = 60
/** Invitation emails (first sends and resends) one space can send per day. */
export const INVITE_EMAILS_PER_WINDOW = 100
export const INVITE_WINDOW_SECONDS = 24 * 60 * 60

function secondsFrom(now: Date, target: number) {
  return Math.max(1, Math.ceil((target - now.getTime()) / 1000))
}

function inWindow(sentAt: readonly Date[], now: Date) {
  const start = now.getTime() - INVITE_WINDOW_SECONDS * 1000
  return sentAt
    .map((date) => date.getTime())
    .filter((time) => time > start)
    .toSorted((a, b) => a - b)
}

export function remainingInviteEmails(sentAt: readonly Date[], now: Date) {
  return Math.max(0, INVITE_EMAILS_PER_WINDOW - inWindow(sentAt, now).length)
}

/** Seconds until `needed` more emails fit in the space's daily cap; 0 if they fit. */
export function inviteLimitRetryAfter(
  sentAt: readonly Date[],
  now: Date,
  needed = 1
) {
  const times = inWindow(sentAt, now)
  const toFree = times.length + needed - INVITE_EMAILS_PER_WINDOW
  if (toFree <= 0) return 0
  const frees = times[Math.min(toFree, times.length) - 1] ?? now.getTime()
  return secondsFrom(now, frees + INVITE_WINDOW_SECONDS * 1000)
}

export type ResendBlock =
  | { code: "COOLDOWN"; retryAfter: number }
  | { code: "INVITE_LIMIT"; retryAfter: number }

/**
 * Whether one invitation may be emailed again: not within a minute of its
 * last email, and not past the space's daily cap. The cooldown is judged
 * first because it is the one the person can act on right away.
 */
export function resendBlock({
  now,
  invitationSentAt,
  spaceSentAt,
}: {
  now: Date
  invitationSentAt: readonly Date[]
  spaceSentAt: readonly Date[]
}): ResendBlock | null {
  const last = Math.max(0, ...invitationSentAt.map((date) => date.getTime()))
  if (last > 0) {
    const cooldownEnd = last + INVITE_RESEND_COOLDOWN_SECONDS * 1000
    if (now.getTime() < cooldownEnd) {
      return { code: "COOLDOWN", retryAfter: secondsFrom(now, cooldownEnd) }
    }
  }
  const retryAfter = inviteLimitRetryAfter(spaceSentAt, now)
  return retryAfter > 0 ? { code: "INVITE_LIMIT", retryAfter } : null
}

/**
 * Shows enough of an address for its owner to recognise it ("g•••@gmail.com")
 * without handing the full address to whoever holds the link.
 */
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@")
  if (at < 1) return "•••"
  return `${email.slice(0, 1)}•••${email.slice(at)}`
}
