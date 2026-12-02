import { desc, eq, sql } from "drizzle-orm"

import { getDb } from "../db"
import { verifications } from "../db/schema"
import { getEnv } from "../env"
import { sendConfirmationEmail } from "../email/send-confirmation-email"
import { ApiError } from "../http/errors"
import {
  CONFIRMATION_CODE_TTL_MINUTES,
  CONFIRMATION_COOLDOWN_SECONDS,
  confirmationIdentifier,
  cooldownRemainingSeconds,
  decodeStoredCode,
  encodeStoredCode,
  generateConfirmationCode,
  hashConfirmationCode,
  judgeConfirmationCode,
  type ConfirmationAction,
} from "./confirmation-code"

/**
 * Creates and emails a code, replacing any earlier one. A new request inside
 * the cooldown is refused so the endpoint cannot be used to flood an inbox.
 */
export async function issueConfirmationCode({
  userId,
  email,
  action,
}: {
  userId: string
  email: string
  action: ConfirmationAction
}) {
  const identifier = confirmationIdentifier(action, userId)
  const code = generateConfirmationCode()
  const now = new Date()

  await getDb().transaction(async (tx) => {
    // Serializes concurrent requests for the same user and action, so two
    // clicks cannot both pass the cooldown check.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${identifier}))`)

    const [latest] = await tx
      .select({ createdAt: verifications.createdAt })
      .from(verifications)
      .where(eq(verifications.identifier, identifier))
      .orderBy(desc(verifications.createdAt))
      .limit(1)

    const retryAfter = latest
      ? cooldownRemainingSeconds(latest.createdAt, now)
      : 0
    if (retryAfter > 0) {
      throw new ApiError(
        429,
        "COOLDOWN",
        "Wait before asking for another code",
        {
          retryAfter,
        }
      )
    }

    await tx
      .delete(verifications)
      .where(eq(verifications.identifier, identifier))
    await tx.insert(verifications).values({
      id: crypto.randomUUID(),
      identifier,
      value: encodeStoredCode(
        hashConfirmationCode(getEnv().BETTER_AUTH_SECRET, identifier, code),
        0
      ),
      expiresAt: new Date(
        now.getTime() + CONFIRMATION_CODE_TTL_MINUTES * 60_000
      ),
      createdAt: now,
      updatedAt: now,
    })
  })

  try {
    await sendConfirmationEmail({ email, code, action })
  } catch (error) {
    // Nothing reached the inbox, so the cooldown must not lock the user out.
    await getDb()
      .delete(verifications)
      .where(eq(verifications.identifier, identifier))
    throw error
  }

  return { cooldownSeconds: CONFIRMATION_COOLDOWN_SECONDS }
}

/**
 * Checks a code and consumes it (single use). A wrong guess costs one of the
 * five attempts; an expired or exhausted code is deleted. Every failure
 * answers the same INVALID_CODE.
 */
export async function consumeConfirmationCode({
  userId,
  action,
  code,
}: {
  userId: string
  action: ConfirmationAction
  code: string
}) {
  const identifier = confirmationIdentifier(action, userId)
  const secret = getEnv().BETTER_AUTH_SECRET

  const verdict = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(verifications)
      .where(eq(verifications.identifier, identifier))
      .orderBy(desc(verifications.createdAt))
      .limit(1)
      .for("update")

    if (!row) return "missing" as const

    const result = judgeConfirmationCode({
      stored: row.value,
      expiresAt: row.expiresAt,
      now: new Date(),
      provided: code,
      secret,
      identifier,
    })

    if (result === "wrong") {
      const { hash, attempts } = decodeStoredCode(row.value)
      await tx
        .update(verifications)
        .set({ value: encodeStoredCode(hash, attempts + 1) })
        .where(eq(verifications.id, row.id))
    } else {
      // Used, expired or out of attempts: the code is gone either way.
      await tx.delete(verifications).where(eq(verifications.id, row.id))
    }
    return result
  })

  if (verdict !== "ok") {
    throw new ApiError(400, "INVALID_CODE", "The code is invalid or expired")
  }
}
