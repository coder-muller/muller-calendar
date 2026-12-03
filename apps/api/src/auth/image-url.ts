import { APIError } from "better-auth/api"

const IMAGE_URL_MAX_LENGTH = 2048

/** Images render in `<img>` under a CSP that allows https; nothing else is kept. */
export function isValidImageUrl(value: string) {
  if (value.length > IMAGE_URL_MAX_LENGTH) return false
  try {
    return new URL(value).protocol === "https:"
  } catch {
    return false
  }
}

/** Routes that write the person's own `image`. */
export const USER_IMAGE_PATHS = new Set(["/update-user", "/sign-up/email"])

/**
 * Checks the `image` of a user write. Absent, null and "" pass ("" means no
 * photo and is stored as null); anything else must be a short https URL.
 * Returns the body patch to apply, if any.
 */
export function checkUserImage(
  record: Record<string, unknown> | undefined
): { image: null } | undefined {
  const image = record?.image
  if (image === undefined || image === null) return undefined
  if (image === "") return { image: null }
  if (typeof image !== "string" || !isValidImageUrl(image)) {
    throw APIError.from("BAD_REQUEST", {
      code: "INVALID_IMAGE",
      message: "The image must be an https URL",
    })
  }
  return undefined
}
