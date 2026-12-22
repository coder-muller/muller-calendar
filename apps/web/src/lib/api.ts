import { hc } from "hono/client"
// Type-only: the server's code never reaches the browser bundle.
import type { AppType } from "api/client"

import {
  errorMessageFor,
  SPACE_CHANGED,
  SPACE_CHANGED_MESSAGE,
} from "@/lib/api-messages"
import { NETWORK_ERROR } from "@/lib/auth/error-messages"
import { isRecord } from "@/lib/is-record"
import { REALTIME_ORIGIN_HEADER } from "@/lib/realtime/constants"
import { realtimeOrigin } from "@/lib/realtime/origin"
import {
  getBelievedSpaceId,
  notifySpaceChanged,
  SPACE_HEADER,
} from "@/lib/spaces/space-header"

function pathOf(input: Parameters<typeof fetch>[0]): string {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url
  try {
    return new URL(url, window.location.origin).pathname
  } catch {
    return ""
  }
}

/**
 * Adds `x-space-id` (and this tab's realtime origin) to every `/api/spaces/*`
 * call.
 */
const fetchWithSpace: typeof fetch = (input, init) => {
  const spaceId = getBelievedSpaceId()
  if (!pathOf(input).startsWith("/api/spaces/")) return fetch(input, init)

  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined)
  )
  // A call that names its space (query/mutation of that space) keeps it.
  if (spaceId && !headers.has(SPACE_HEADER)) headers.set(SPACE_HEADER, spaceId)
  headers.set(REALTIME_ORIGIN_HEADER, realtimeOrigin)
  return fetch(input, { ...init, headers })
}

/** Typed RPC client for the custom routes (`/api/spaces/*`, `/api/account/*`). */
export const api = hc<AppType>("/", { fetch: fetchWithSpace })

export { SPACE_CHANGED, SPACE_CHANGED_MESSAGE }

/** Every failed call, from our routes or from better-auth, ends up as this. */
export class ApiError extends Error {
  readonly code: string
  readonly status: number
  /** Seconds to wait before retrying; sent with `COOLDOWN`. */
  readonly retryAfter: number | undefined

  constructor(
    code: string,
    message: string,
    status: number,
    retryAfter?: number
  ) {
    super(message)
    this.name = "ApiError"
    this.code = code
    this.status = status
    this.retryAfter = retryAfter
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

/**
 * The JSON of a typed Hono response. Routes declare their success body only;
 * failures reach us through the server's error handler, untyped, so the
 * status is not narrowed to 2xx. A variant typed as a failure is left out.
 */
type SuccessData<R> = R extends { ok: false }
  ? never
  : R extends { json(): Promise<infer T> }
    ? T
    : never

async function readBody(response: Response): Promise<unknown> {
  const type = response.headers.get("content-type") ?? ""
  if (!type.includes("json")) return undefined

  try {
    return await response.json()
  } catch {
    return undefined
  }
}

/**
 * Awaits a Hono RPC call and returns its JSON, or throws an `ApiError`.
 * A dropped connection becomes `NETWORK` (status 0), so callers handle one
 * error shape. Routes that answer with an empty body resolve to `undefined`.
 */
export async function unwrap<R extends Response>(
  request: Promise<R>
): Promise<SuccessData<R>> {
  let response: R

  try {
    response = await request
  } catch {
    throw new ApiError("NETWORK", NETWORK_ERROR, 0)
  }

  const body = await readBody(response)

  if (!response.ok) {
    const code =
      isRecord(body) && typeof body.code === "string" ? body.code : ""
    const message =
      isRecord(body) && typeof body.message === "string" ? body.message : ""
    const retryAfter =
      isRecord(body) && typeof body.retryAfter === "number"
        ? body.retryAfter
        : undefined

    // Another tab or device switched spaces: refresh instead of showing an error.
    if (response.status === 409 && code === SPACE_CHANGED) notifySpaceChanged()

    throw new ApiError(
      code || `HTTP_${response.status}`,
      message,
      response.status,
      retryAfter
    )
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the shape is the route's declared output, checked by the server's types
  return body as SuccessData<R>
}

type AuthResult<T> = Promise<{
  data: T | null
  error: {
    code?: string | undefined
    message?: string | undefined
    status: number
  } | null
}>

/**
 * The same for the better-auth client, which returns `{ data, error }`
 * instead of throwing: unwraps `data`, throws an `ApiError` on `error`.
 */
export async function unwrapAuth<T>(request: AuthResult<T>): Promise<T> {
  let result: Awaited<AuthResult<T>>

  try {
    result = await request
  } catch {
    throw new ApiError("NETWORK", NETWORK_ERROR, 0)
  }

  if (result.error) {
    const { code, message, status } = result.error
    throw new ApiError(code ?? `HTTP_${status}`, message ?? "", status)
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- better-auth answers data when there is no error
  return result.data as T
}

/**
 * pt-BR copy for any error from a hook. The code decides; the server's own
 * `message` is never shown (it is not localized). Unknown codes use the
 * caller's `fallback`, which should say what failed and what to do next.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!isApiError(error)) return fallback
  return errorMessageFor(error, fallback)
}
