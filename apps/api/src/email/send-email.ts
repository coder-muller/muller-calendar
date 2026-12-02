import { Resend } from "resend"

import { getEnv } from "../env"

let client: Resend | undefined

function getClient(apiKey: string) {
  client ??= new Resend(apiKey)
  return client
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
 * Sends through Resend, or prints the message when `EMAIL_DELIVERY` is
 * `console` (the env schema never allows that in production), so the API log
 * stands in for the inbox during development.
 */
export async function deliverEmail(
  message: { to: string; subject: string; html: string; text: string },
  consoleLine: string
): Promise<void> {
  if (getEnv().EMAIL_DELIVERY === "console") {
    console.info(`[email] ${message.to} · ${message.subject} · ${consoleLine}`)
    return
  }

  await sendEmail(message)
}
