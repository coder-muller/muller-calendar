import { api, unwrap } from "@/lib/api"
import type { UndoTarget } from "@/lib/images/undo"
import {
  uploadImage,
  type ImageChange,
  type UploadOptions,
} from "@/lib/images/upload-image"
import { SPACE_HEADER } from "@/lib/spaces/space-header"

const logo = api.api.spaces.logo

/**
 * A call that names its space keeps it (see `fetchWithSpace`): a space that
 * was just created is not the one the tab believes in yet.
 */
function inSpace(spaceId: string | undefined) {
  return spaceId ? { headers: { [SPACE_HEADER]: spaceId } } : undefined
}

/** Uploads a cropped logo and makes it the logo of the (active) space. */
export function uploadLogo(
  blob: Blob,
  options: UploadOptions & { spaceId?: string }
) {
  const space = inSpace(options.spaceId)
  return uploadImage(
    blob,
    {
      createUrl: (json) => unwrap(logo["upload-url"].$post({ json }, space)),
      finalize: async (key) => {
        const result = await unwrap(
          logo.$put({ json: { source: "upload", key } }, space)
        )
        return { image: result.logo, previousKey: result.previousKey }
      },
    },
    options
  )
}

/** Each call below names its space: the active one may change before it ends. */
export async function drawLogo(
  seed: string,
  spaceId?: string
): Promise<ImageChange> {
  const result = await unwrap(
    logo.$put({ json: { source: "dice", seed } }, inSpace(spaceId))
  )
  return { image: result.logo, previousKey: result.previousKey }
}

export async function removeLogo(spaceId?: string): Promise<ImageChange> {
  const result = await unwrap(logo.$delete(undefined, inSpace(spaceId)))
  return { image: result.logo, previousKey: result.previousKey }
}

/** Puts back what a change replaced (see `resolveUndo`). */
export async function restoreLogo(
  target: UndoTarget,
  spaceId?: string
): Promise<ImageChange> {
  if (target.type === "upload") {
    const result = await unwrap(
      logo.$put(
        { json: { source: "upload", key: target.key } },
        inSpace(spaceId)
      )
    )
    return { image: result.logo, previousKey: result.previousKey }
  }
  if (target.type === "dice") return drawLogo(target.seed, spaceId)
  if (target.type === "remove") return removeLogo(spaceId)
  throw new Error("There is nothing to restore")
}

/**
 * The picture chosen while creating a space: sent once the space exists.
 * Never throws; `false` means the space keeps its drawn logo.
 */
export async function uploadFirstLogo(blob: Blob, spaceId: string) {
  try {
    await uploadLogo(blob, {
      spaceId,
      onProgress: () => undefined,
      signal: new AbortController().signal,
    })
    return true
  } catch {
    return false
  }
}
