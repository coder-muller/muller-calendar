import { inArray } from "drizzle-orm"

import { getDb } from "../db"
import { organizations } from "../db/schema"

const SLUG_MAX_LENGTH = 48
const SLUG_SUFFIXES = ["hq", "app", "team", "cloud"]
const NUMBERED_CANDIDATES = 98

/** Lowercase ascii words joined by dashes; accents are folded, not dropped. */
export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replaceAll(/\p{Mn}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replaceAll(/-+$/g, "")
}

/**
 * The slugs to try for a name, in order: the plain one, a few readable
 * suffixes, then numbers. One query checks them all.
 */
export function slugCandidates(name: string): string[] {
  const base = slugify(name) || "space"
  return [
    base,
    ...SLUG_SUFFIXES.map((suffix) => `${base}-${suffix}`),
    ...Array.from(
      { length: NUMBERED_CANDIDATES },
      (_, index) => `${base}-${index + 2}`
    ),
  ]
}

/** First candidate not in `taken`, or a time-based one when all are taken. */
export function pickSlug(name: string, taken: ReadonlySet<string>): string {
  const candidates = slugCandidates(name)
  return (
    candidates.find((candidate) => !taken.has(candidate)) ??
    `${candidates[0]}-${Date.now().toString(36)}`
  )
}

export async function generateUniqueSlug(name: string): Promise<string> {
  const rows = await getDb()
    .select({ slug: organizations.slug })
    .from(organizations)
    .where(inArray(organizations.slug, slugCandidates(name)))

  return pickSlug(name, new Set(rows.map((row) => row.slug)))
}
