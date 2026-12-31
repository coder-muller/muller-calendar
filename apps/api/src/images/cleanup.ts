import { or, sql } from "drizzle-orm"

import { getDb } from "../db"
import { storedFiles } from "../db/schema"
import { trashKey } from "./objects"
import { spacePrefixes, userPrefixes } from "./policy"
import { deleteOldObjects } from "./r2"
import { sweepImages } from "./sweep"

/**
 * Clears everything stored for deleted owners, after their rows are gone.
 * Never fails the request: what is left here nobody can reach, and the hourly
 * sweep comes back for it.
 */
export async function deleteOwnedImages(owners: {
  userId?: string
  spaceIds?: string[]
}) {
  const prefixes = [
    ...(owners.userId ? userPrefixes(owners.userId) : []),
    ...(owners.spaceIds ?? []).flatMap(spacePrefixes),
  ]
  if (prefixes.length === 0) return
  const results = await Promise.allSettled([
    getDb()
      .update(storedFiles)
      .set({ key: trashKey })
      .where(
        or(
          ...prefixes.map(
            (prefix) => sql`starts_with(${storedFiles.key}, ${prefix})`
          )
        )
      ),
    ...prefixes.map(deleteOldObjects),
  ])
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("[images] could not clear stored images", result.reason)
    }
  }
  void sweepImages()
}
