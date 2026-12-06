import { Hono, type Context } from "hono"
import { bodyLimit } from "hono/body-limit"

import { accountRoutes } from "./account/routes"
import { maskOtpStatus } from "./auth/mask-otp-status"
import { auth } from "./auth/server"
import { MAXIMUM_IMPORT_BODY_BYTES } from "./calendar/import/types"
import { handleError } from "./http/errors"
import { publicInvitationRoutes } from "./spaces/public-invitation-routes"
import { spacesRoutes } from "./spaces/routes"
import { retryOnSlugConflict } from "./spaces/slug"

/** Every body here is a few fields of JSON; 64 KB is far past honest use. */
const MAX_BODY_BYTES = 64 * 1024
/** The one route that takes a whole .ics file (see calendar/import). */
const IMPORT_PATH = "/api/spaces/imports/ics"
const CREATE_SPACE_PATH = "/api/auth/organization/create"

const payloadTooLarge = (c: Context) =>
  c.json(
    { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" },
    413
  )
const defaultBodyLimit = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: payloadTooLarge,
})
const importBodyLimit = bodyLimit({
  maxSize: MAXIMUM_IMPORT_BODY_BYTES,
  onError: payloadTooLarge,
})

/**
 * One chained expression so `AppType` carries every route's request and
 * response types for `hc<AppType>` in the web app.
 */
export const app = new Hono()
  .basePath("/api")
  .onError(handleError)
  // Exact path match: only this route gets the large limit, nothing a
  // caller can append to a URL reaches it.
  .use((c, next) =>
    (c.req.path === IMPORT_PATH ? importBodyLimit : defaultBodyLimit)(c, next)
  )
  .get("/health", (c) => c.json({ status: "ok" }))
  .get("/hello", (c) => c.json({ message: "Hello World" }))
  // better-auth owns everything under its basePath (/api/auth).
  .on(["GET", "POST"], "/auth/*", async (c) => {
    const handle = async () => {
      if (c.req.method !== "POST" || c.req.path !== CREATE_SPACE_PATH) {
        return auth.handler(c.req.raw)
      }
      // Two creations of one name can race for the same slug: run again.
      const body = await c.req.text()
      return retryOnSlugConflict({
        attempt: () => {
          const request = new Request(c.req.url, {
            method: "POST",
            headers: c.req.raw.headers,
            body,
          })
          return { request, run: () => auth.handler(request) }
        },
      })
    }
    return maskOtpStatus(c.req.path, await handle())
  })
  .get("/me", async (c) => {
    const result = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!result) return c.json({ message: "Unauthorized" }, 401)
    // Never the session token: the cookie carries it, scripts don't need it.
    const { id, expiresAt, createdAt } = result.session
    return c.json(
      { user: result.user, session: { id, expiresAt, createdAt } },
      200
    )
  })
  .route("/spaces", spacesRoutes)
  .route("/account", accountRoutes)
  .route("/invitations", publicInvitationRoutes)

export type AppType = typeof app
