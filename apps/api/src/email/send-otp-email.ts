import {
  otpEmailHtml,
  otpEmailSubject,
  otpEmailText,
  type OtpEmailType,
} from "./otp-email"
import { isEmailConfigured, sendEmail } from "./send-email"

export async function sendOtpEmail({
  email,
  otp,
  type,
}: {
  email: string
  otp: string
  type: OtpEmailType
}): Promise<void> {
  if (!isEmailConfigured()) {
    if (process.env.NODE_ENV === "production") {
      console.error("[email] RESEND_API_KEY is required in production")
      throw new Error("Could not send the email")
    }
    // Local development without a provider: the console is the inbox.
    console.info(`[email] ${type} code for ${email}: ${otp}`)
    return
  }

  await sendEmail({
    to: email,
    subject: otpEmailSubject(type),
    html: otpEmailHtml({ otp, type }),
    text: otpEmailText({ otp, type }),
  })
}
