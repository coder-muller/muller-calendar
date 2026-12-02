import { APIError } from "better-auth/api"

const SPACE_NAME_MAX = 60
const LOGO_MAX_LENGTH = 2048

/** Logos render in `<img>` under a CSP that allows https; nothing else is kept. */
export function isValidLogoUrl(value: string) {
  if (value.length > LOGO_MAX_LENGTH) return false
  try {
    return new URL(value).protocol === "https:"
  } catch {
    return false
  }
}

/**
 * Checks the user-editable fields of a space on create/update. Only fields
 * that are present are checked, so partial updates pass.
 */
export function validateSpaceFields(
  fields: Record<string, unknown> | undefined
) {
  const name = fields?.name
  if (name !== undefined) {
    const trimmed = typeof name === "string" ? name.trim() : ""
    if (trimmed.length === 0 || trimmed.length > SPACE_NAME_MAX) {
      throw APIError.from("BAD_REQUEST", {
        code: "INVALID_SPACE_NAME",
        message: `The name needs 1 to ${SPACE_NAME_MAX} characters`,
      })
    }
  }

  const logo = fields?.logo
  if (logo !== undefined && logo !== null && logo !== "") {
    if (typeof logo !== "string" || !isValidLogoUrl(logo)) {
      throw APIError.from("BAD_REQUEST", {
        code: "INVALID_LOGO",
        message: "The logo must be an https URL",
      })
    }
  }
}
