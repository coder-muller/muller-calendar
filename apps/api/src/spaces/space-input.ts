import { APIError } from "better-auth/api"

import { isValidImageUrl } from "../auth/image-url"

const SPACE_NAME_MAX = 60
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
    if (typeof logo !== "string" || !isValidImageUrl(logo)) {
      throw APIError.from("BAD_REQUEST", {
        code: "INVALID_LOGO",
        message: "The logo must be an https URL",
      })
    }
  }
}
