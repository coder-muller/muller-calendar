import { APIError } from "better-auth/api"

import { diceSeedFromLogo } from "../images/shared"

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
}

/**
 * A new space may only start with no logo or a DiceBear one built by
 * `spaceLogoUrl`; uploads go through /api/spaces/logo once the space exists.
 */
export function validateNewSpaceLogo(logo: unknown) {
  if (logo === undefined || logo === null || logo === "") return
  if (typeof logo !== "string" || diceSeedFromLogo(logo) === null) {
    throw APIError.from("BAD_REQUEST", {
      code: "INVALID_LOGO",
      message: "The logo must be a generated one",
    })
  }
}

/** Photos and logos only change through the upload routes. */
export function assertNotSetByClient(
  fields: Record<string, unknown> | undefined,
  field: string,
  code: string
) {
  if (fields && field in fields) {
    throw APIError.from("BAD_REQUEST", {
      code,
      message: `Use the upload routes to change the ${field}`,
    })
  }
}
