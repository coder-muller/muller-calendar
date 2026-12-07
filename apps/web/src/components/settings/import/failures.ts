import {
  apiErrorMessage,
  isApiError,
  SPACE_CHANGED,
  SPACE_CHANGED_MESSAGE,
} from "@/lib/api"

export const READ_FALLBACK = "Não deu para ler este arquivo. Tente de novo."
const SERVER_FALLBACK = "Não foi possível falar com o servidor. Tente de novo."
export const IMPORT_FALLBACK =
  "Não deu para importar este calendário. Tente de novo."

/** The space of the page is no longer the one the import started in. */
export function isSpaceChanged(error: unknown): boolean {
  if (isApiError(error)) return error.code === SPACE_CHANGED
  return error instanceof Error && error.name === "SpaceMismatchError"
}

/**
 * A failure that trying the same thing again cannot fix: the server refused
 * (a calendar limit, no permission, a calendar that cannot hold events).
 * Network trouble, a timeout, a busy server, an expired session and a space
 * switched in another tab can be retried.
 */
export function isPermanentFailure(error: unknown): boolean {
  if (!isApiError(error)) return false
  if (error.code === SPACE_CHANGED) return false
  const { status } = error
  return (
    status >= 400 &&
    status < 500 &&
    status !== 401 &&
    status !== 408 &&
    status !== 429
  )
}

/** The server could not be reached or answered with a failure of its own. */
export function isServerTrouble(error: unknown): boolean {
  if (!isApiError(error)) return false
  const { status } = error
  return status === 0 || status >= 500 || status === 408 || status === 429
}

/** pt-BR copy for a failed request of the import. */
export function importErrorMessage(error: unknown, fallback: string): string {
  if (isSpaceChanged(error)) return SPACE_CHANGED_MESSAGE
  return apiErrorMessage(error, fallback)
}

/**
 * Why a dry run failed: what the server said about the file, or, when it
 * never got to look at it (network, timeout, 5xx), that it could not be
 * reached, not that the file is bad.
 */
export function checkErrorMessage(error: unknown): string {
  if (isSpaceChanged(error)) return SPACE_CHANGED_MESSAGE
  const known = apiErrorMessage(error, "")
  if (known) return known
  return isServerTrouble(error) ? SERVER_FALLBACK : READ_FALLBACK
}
