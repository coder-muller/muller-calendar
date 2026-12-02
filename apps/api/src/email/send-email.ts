import { Resend } from "resend"

import { getEnv } from "../env"

let client: Resend | undefined

function getClient(apiKey: string) {
  client ??= new Resend(apiKey)
  return client
}

/** Whether a real provider is configured; false is only allowed outside production. */
export function isEmailConfigured() {
  return Boolean(getEnv().RESEND_API_KEY)
}

export async function sendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string
  subject: string
  html: string
  text: string
}): Promise<void> {
  const apiKey = getEnv().RESEND_API_KEY
  if (!apiKey) {
    console.error("[email] RESEND_API_KEY is not set")
    throw new Error("Could not send the email")
  }

  const { error } = await getClient(apiKey).emails.send({
    from: getEnv().EMAIL_FROM,
    to,
    subject,
    html,
    text,
  })

  if (error) {
    // Provider details stay in the log; callers only see a generic failure.
    console.error(`[email] Resend error ${error.name}: ${error.message}`)
    throw new Error("Could not send the email")
  }
}

/**
 * Sends through Resend, or, without a provider outside production, prints
 * `devLog` so the console stands in for the inbox. Production without a key
 * fails loudly instead of silently dropping the message.
 */
export async function deliverEmail(
  message: { to: string; subject: string; html: string; text: string },
  devLog: string
): Promise<void> {
  if (!isEmailConfigured()) {
    if (process.env.NODE_ENV === "production") {
      console.error("[email] RESEND_API_KEY is required in production")
      throw new Error("Could not send the email")
    }
    console.info(`[email] ${devLog}`)
    return
  }

  await sendEmail(message)
}
