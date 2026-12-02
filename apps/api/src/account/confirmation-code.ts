import { createHmac, randomInt, timingSafeEqual } from "node:crypto"

import { CONFIRMATION_CODE_LENGTH } from "../spaces/shared"

/**
 * Pure rules of the email code that confirms destructive actions. Storage
 * lives in `confirmation-store.ts`; keeping the rules apart lets them be
 * tested without a database.
 */
export const CONFIRMATION_ACTIONS = [
  "delete-account",
  "delete-space",
  "transfer-ownership",
] as const

export type ConfirmationAction = (typeof CONFIRMATION_ACTIONS)[number]

export const CONFIRMATION_CODE_TTL_MINUTES = 10
export const CONFIRMATION_MAX_ATTEMPTS = 5
export const CONFIRMATION_COOLDOWN_SECONDS = 60

/** One live code per user and action, kept in better-auth's `verifications`. */
export function confirmationIdentifier(
  action: ConfirmationAction,
  userId: string
) {
  return `confirm:${action}:${userId}`
}

export function generateConfirmationCode(): string {
  return String(randomInt(0, 10 ** CONFIRMATION_CODE_LENGTH)).padStart(
    CONFIRMATION_CODE_LENGTH,
    "0"
  )
}

/**
 * Keyed HMAC so a leaked table cannot be brute-forced offline (a 6-digit
 * space is tiny); the identifier is part of the input so a code never
 * verifies for another user or action.
 */
export function hashConfirmationCode(
  secret: string,
  identifier: string,
  code: string
) {
  return createHmac("sha256", secret)
    .update(`${identifier}:${code}`)
    .digest("hex")
}

export function encodeStoredCode(hash: string, attempts: number) {
  return `${hash}:${attempts}`
}

export function decodeStoredCode(value: string) {
  const separator = value.lastIndexOf(":")
  if (separator === -1) return { hash: value, attempts: 0 }

  const attempts = Number.parseInt(value.slice(separator + 1), 10)
  return {
    hash: value.slice(0, separator),
    attempts: Number.isNaN(attempts) ? CONFIRMATION_MAX_ATTEMPTS : attempts,
  }
}

export type CodeVerdict = "ok" | "wrong" | "expired" | "exhausted"

/**
 * Decides one attempt against a stored code. The caller persists the outcome:
 * delete on "ok"/"expired"/"exhausted", store `attempts + 1` on "wrong".
 */
export function judgeConfirmationCode({
  stored,
  expiresAt,
  now,
  provided,
  secret,
  identifier,
}: {
  stored: string
  expiresAt: Date
  now: Date
  provided: string
  secret: string
  identifier: string
}): CodeVerdict {
  if (expiresAt.getTime() <= now.getTime()) return "expired"

  const { hash, attempts } = decodeStoredCode(stored)
  if (attempts >= CONFIRMATION_MAX_ATTEMPTS) return "exhausted"

  const expected = Buffer.from(hash, "hex")
  const actual = Buffer.from(
    hashConfirmationCode(secret, identifier, provided),
    "hex"
  )
  const matches =
    expected.length === actual.length && timingSafeEqual(expected, actual)

  return matches ? "ok" : "wrong"
}

/** Seconds until another code may be sent; 0 when sending is allowed. */
export function cooldownRemainingSeconds(createdAt: Date, now: Date) {
  const elapsed = (now.getTime() - createdAt.getTime()) / 1000
  return Math.max(0, Math.ceil(CONFIRMATION_COOLDOWN_SECONDS - elapsed))
}
