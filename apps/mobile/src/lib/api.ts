import type { AppType } from "api/client"
import { hc } from "hono/client"
import { errorMessageFor, SPACE_CHANGED } from "web/api-messages"
import { NETWORK_ERROR } from "web/auth/error-messages"

import { authClient } from "./auth"
import { API_URL } from "./config"

/** The space this app believes is active; sent as `x-space-id` (see the web's space-header). */
export const SPACE_HEADER = "x-space-id"
let believedSpaceId: string | null = null
let onSpaceChanged: (() => void) | null = null

export function setBelievedSpaceId(spaceId: string | null) {
  believedSpaceId = spaceId
}

export function getBelievedSpaceId() {
  return believedSpaceId
}

/** Installed by the signed-in layout: a 409 SPACE_CHANGED refreshes the session. */
export function setSpaceChangedHandler(handler: (() => void) | null) {
  onSpaceChanged = handler
}

const REQUEST_TIMEOUT_MS = 20_000

/**
 * Every API call: the session cookie from the Keychain (never a cookie jar:
 * `credentials: "omit"`), the believed space on `/api/spaces/*`, and a
 * timeout so a dead network fails instead of spinning forever.
 */
const apiFetch: typeof fetch = async (input, init) => {
  const request = new Request(input, init)
  const url = new URL(request.url)
  // The cookie is only ever sent to the API itself.
  if (url.origin !== API_URL)
    throw new Error("Refusing to send credentials off-origin")

  const headers = new Headers(request.headers)
  const cookie = await authClient.getCookie()
  if (cookie) headers.set("Cookie", cookie)
  if (
    url.pathname.startsWith("/api/spaces/") &&
    believedSpaceId &&
    !headers.has(SPACE_HEADER)
  ) {
    headers.set(SPACE_HEADER, believedSpaceId)
  }

  // Hermes has no AbortSignal.timeout/any: one controller follows both.
  const controller = new AbortController()
  const timer = setTimeout(
    () => controller.abort(new TimeoutError()),
    REQUEST_TIMEOUT_MS
  )
  const outer = init?.signal
  const forward = () => controller.abort(outer?.reason)
  if (outer?.aborted) forward()
  outer?.addEventListener("abort", forward)
  try {
    return await fetch(url, {
      method: request.method,
      headers,
      body: init?.body,
      signal: controller.signal,
      credentials: "omit",
    })
  } catch (error) {
    if (controller.signal.reason instanceof TimeoutError)
      throw controller.signal.reason
    throw error
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener("abort", forward)
  }
}

class TimeoutError extends Error {
  constructor() {
    super("Request timed out")
    this.name = "TimeoutError"
  }
}

/** Typed RPC client for the custom routes, same types as the web app. */
export const api = hc<AppType>(API_URL, { fetch: apiFetch })

export class ApiError extends Error {
  readonly code: string
  readonly status: number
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

/** What a Hono RPC call resolves to (its own Response type, not RN's global one). */
type RpcResponse = {
  ok: boolean
  status: number
  headers: { get(name: string): string | null }
  json(): Promise<unknown>
}

type SuccessData<R> = R extends { ok: false }
  ? never
  : R extends { json(): Promise<infer T> }
    ? T
    : never

function stringField(body: unknown, key: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined
  const value: unknown = Reflect.get(body, key)
  return typeof value === "string" ? value : undefined
}

function numberField(body: unknown, key: string): number | undefined {
  if (typeof body !== "object" || body === null) return undefined
  const value: unknown = Reflect.get(body, key)
  return typeof value === "number" ? value : undefined
}

/** Awaits a Hono RPC call and returns its JSON, or throws an `ApiError`. */
export async function unwrap<R extends RpcResponse>(
  request: Promise<R>
): Promise<SuccessData<R>> {
  let response: R
  try {
    response = await request
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ApiError("TIMEOUT", "", 0)
    }
    throw new ApiError("NETWORK", NETWORK_ERROR, 0)
  }

  const type = response.headers.get("content-type") ?? ""
  let body: unknown
  if (type.includes("json")) {
    try {
      body = await response.json()
    } catch {
      body = undefined
    }
  }

  if (!response.ok) {
    const code = stringField(body, "code") ?? ""
    if (response.status === 409 && code === SPACE_CHANGED) onSpaceChanged?.()
    throw new ApiError(
      code || `HTTP_${response.status}`,
      stringField(body, "message") ?? "",
      response.status,
      numberField(body, "retryAfter")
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

/** The better-auth client answers `{ data, error }`; this throws an `ApiError` instead. */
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

/** pt-BR copy for any error, the same words as the web app. */
export function errorMessage(error: unknown, fallback: string): string {
  if (!isApiError(error)) return fallback
  return errorMessageFor(error, fallback)
}
