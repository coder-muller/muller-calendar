import { Hono } from "hono"

import { maskOtpStatus } from "./auth/mask-otp-status"
import { auth } from "./auth/server"

export const app = new Hono()
  .basePath("/api")
  .get("/health", (c) => c.json({ status: "ok" }))
  .get("/hello", (c) => c.json({ message: "Hello World" }))
  // better-auth owns everything under its basePath (/api/auth).
  .on(["GET", "POST"], "/auth/*", async (c) =>
    maskOtpStatus(c.req.path, await auth.handler(c.req.raw))
  )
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

export type AppType = typeof app
