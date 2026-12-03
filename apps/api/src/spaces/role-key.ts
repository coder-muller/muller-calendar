import { randomInt } from "node:crypto"

const MAX_BASE_LENGTH = 24
const SUFFIX_LENGTH = 6
const SUFFIX_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789"

/** Lowercase ascii words joined by dashes, so the key stays readable. */
export function slugifyRoleLabel(label: string): string {
  return label
    .normalize("NFD")
    .replaceAll(/\p{Mn}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, MAX_BASE_LENGTH)
    .replaceAll(/-+$/g, "")
}

/**
 * The fixed key `members.role` points to. The random suffix keeps it unique
 * and, because it always follows a dash, it can never be `owner`, `admin` or
 * `member`. Renaming a role changes its label, never this key.
 */
export function generateRoleKey(label: string): string {
  const base = slugifyRoleLabel(label) || "role"
  const suffix = Array.from(
    { length: SUFFIX_LENGTH },
    () => SUFFIX_ALPHABET[randomInt(SUFFIX_ALPHABET.length)]
  ).join("")
  return `${base}-${suffix}`
}

/** Labels compare without case or accents, so "Gestão" and "gestao" clash. */
export function normalizeRoleLabel(label: string): string {
  return label
    .normalize("NFD")
    .replaceAll(/\p{Mn}/gu, "")
    .trim()
    .toLowerCase()
}
