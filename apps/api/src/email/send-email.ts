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
