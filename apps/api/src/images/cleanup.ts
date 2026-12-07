import { deleteObjectsWithPrefix } from "./objects"
import { spacePrefixes, userPrefixes } from "./policy"

/**
 * Clears everything stored for deleted owners, after their rows are gone.
 * Best effort: a failure is logged and never fails the request, since
 * unreachable objects are harmless.
 */
export async function deleteOwnedImages(owners: {
  userId?: string
  spaceIds?: string[]
}) {
  const prefixes = [
    ...(owners.userId ? userPrefixes(owners.userId) : []),
    ...(owners.spaceIds ?? []).flatMap(spacePrefixes),
  ]
  const results = await Promise.allSettled(
    prefixes.map(deleteObjectsWithPrefix)
  )
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("[images] could not clear stored images", result.reason)
    }
  }
}
