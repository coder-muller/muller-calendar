import { OWNER_ROLE } from "./shared"

/** better-auth lets a member hold several comma-separated roles. */
export function roleParts(role: string): string[] {
  return role
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
}

export function hasOwnerRole(role: string): boolean {
  return roleParts(role).includes(OWNER_ROLE)
}
