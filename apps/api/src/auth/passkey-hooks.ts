import { APIError, getSessionFromCtx } from "better-auth/api"

import { deletePasskeyGrant, hasPasskeyGrant } from "../account/passkey-store"
import { sendPasskeyAddedEmail } from "../email/send-passkey-added-email"

export const PASSKEY_REGISTER_OPTIONS_PATH =
  "/passkey/generate-register-options"
export const PASSKEY_VERIFY_REGISTRATION_PATH = "/passkey/verify-registration"

type HookContext = Parameters<typeof getSessionFromCtx>[0]

/** The session id and email behind a registration, keyed by its request. */
const registering = new WeakMap<Request, { sessionId: string; email: string }>()

/**
 * A session can start or finish a registration only after confirming
 * "add-passkey" (see `/api/account/passkey-grant`). Without it a stolen
 * session cookie could plant a passkey and keep the account forever.
 */
export async function requirePasskeyGrant(ctx: HookContext) {
  const current = await getSessionFromCtx(ctx)
  if (!current || !(await hasPasskeyGrant(current.session.id))) {
    throw APIError.from("FORBIDDEN", {
      code: "PASSKEY_GRANT_REQUIRED",
      message: "Confirm before adding a passkey",
    })
  }
  if (ctx.request) {
    registering.set(ctx.request, {
      sessionId: current.session.id,
      email: current.user.email,
    })
  }
}

/**
 * After a successful registration the grant is spent (one passkey per
 * confirmation) and the account holder is told. Sending runs in the
 * background and never fails the registration, which is already stored.
 */
export async function finishPasskeyRegistration(
  ctx: HookContext & { context: { returned?: unknown } }
) {
  if (!ctx.request) return
  const pending = registering.get(ctx.request)
  if (!pending) return
  registering.delete(ctx.request)

  const returned = ctx.context.returned
  if (returned instanceof Error || !returned || typeof returned !== "object") {
    return
  }

  await deletePasskeyGrant(pending.sessionId)

  const name =
    "name" in returned && typeof returned.name === "string" && returned.name
      ? returned.name
      : "Passkey"
  // Logged by the background handler in the auth config if it rejects.
  ctx.context.runInBackground(
    sendPasskeyAddedEmail({
      email: pending.email,
      name,
      addedAt: new Date(),
    })
  )
}
