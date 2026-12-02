import { Hono } from "hono"

export const app = new Hono()
  .basePath("/api")
  .get("/health", (c) => c.json({ status: "ok" }))
  .get("/hello", (c) => c.json({ message: "Hello World" }))

export type AppType = typeof app
