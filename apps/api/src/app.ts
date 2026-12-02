import { Hono } from "hono"
import { secureHeaders } from "hono/secure-headers"

export const app = new Hono()
  .basePath("/api")
  .use(secureHeaders())
  .get("/health", (c) => c.json({ status: "ok" }))
  .get("/hello", (c) => c.json({ message: "Hello World" }))

export type AppType = typeof app
