/**
 * The space this tab believes is active. The `_authed` guard sets it from the
 * session it just read; every `/api/spaces/*` call sends it as `x-space-id`,
 * so the server can refuse (409 `SPACE_CHANGED`) when another tab or device
 * switched spaces and this screen would show data from the wrong one.
 */
export const SPACE_HEADER = "x-space-id"

let believedSpaceId: string | null = null

export function setBelievedSpaceId(spaceId: string | null) {
  believedSpaceId = spaceId
}

export function getBelievedSpaceId() {
  return believedSpaceId
}

type Listener = () => void

let onSpaceChanged: Listener | null = null

/** Installed once by the signed-in layout; it refreshes spaces. */
export function setSpaceChangedHandler(listener: Listener | null) {
  onSpaceChanged = listener
}

export function notifySpaceChanged() {
  onSpaceChanged?.()
}
