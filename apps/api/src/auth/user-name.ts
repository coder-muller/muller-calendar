import { APIError } from "better-auth/api"

export const USER_NAME_MAX_LENGTH = 80

// oxlint-disable-next-line no-control-regex -- control characters are exactly what is matched
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/

function invalidName(message: string): never {
  throw APIError.from("BAD_REQUEST", { code: "INVALID_NAME", message })
}

/**
 * The `name` a user row may store: trimmed, inner whitespace runs collapsed
 * to one space, no control characters, 1 to 80 characters. Anything else
 * throws INVALID_NAME.
 */
export function normalizeUserName(name: unknown): string {
  if (typeof name !== "string") invalidName("The name must be text")
  if (CONTROL_CHARACTERS.test(name)) {
    invalidName("The name cannot contain control characters")
  }
  const normalized = name.replace(/\s+/g, " ").trim()
  if (!normalized) invalidName("The name cannot be empty")
  if (normalized.length > USER_NAME_MAX_LENGTH) {
    invalidName(`The name must have at most ${USER_NAME_MAX_LENGTH} characters`)
  }
  return normalized
}

/**
 * Checks the `name` of any user write (sign-up, update), as a database hook
 * so no route can skip it. Writes without a name (an image-only update) pass.
 * Returns the row to write when the name needs normalizing.
 */
export function checkUserName<T extends Record<string, unknown>>(
  user: T
): { data: Omit<T, "name"> & { name: string } } | undefined {
  if (!("name" in user) || user.name === undefined) return undefined
  const name = normalizeUserName(user.name)
  return name === user.name ? undefined : { data: { ...user, name } }
}
