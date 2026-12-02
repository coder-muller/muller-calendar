/**
 * Credential limits shared by the auth server and the web forms, so client
 * validation never drifts from what better-auth enforces.
 */
export const OTP_LENGTH = 6
export const OTP_EXPIRES_IN_SECONDS = 600
export const OTP_RESEND_COOLDOWN_SECONDS = 60
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128
