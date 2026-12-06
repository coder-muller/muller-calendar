import { describe, expect, test } from "bun:test"
import { Hono } from "hono"

import { handleError } from "../../http/errors"
import type { SpaceContext, SpaceEnv } from "../../spaces/context"
import { importRoutes } from "./routes"

function appFor() {
  const app = new Hono<SpaceEnv>()
  app.onError(handleError)
  app.use(async (c, next) => {
    const space: SpaceContext = {
      organizationId: "space-1",
      memberId: "member-1",
      role: "member",
      isOwner: false,
      permissions: {},
    }
    c.set("space", space)
    await next()
  })
  app.route("/imports", importRoutes)
  return app
}

function post(body: unknown) {
  return appFor().request("/imports/ics", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

const base = { ics: "BEGIN:VCALENDAR", fallbackTimeZone: "UTC", dryRun: true }

describe("POST /imports/ics body", () => {
  test.each([
    {},
    { ...base, fallbackTimeZone: "Mars/Base" },
    { ...base, dryRun: undefined },
    { ...base, dryRun: false },
    { ...base, dryRun: false, destination: { kind: "existing" } },
    {
      ...base,
      dryRun: false,
      destination: {
        kind: "new",
        name: "  ",
        color: "blue",
        visibility: "space",
      },
    },
    {
      ...base,
      destination: {
        kind: "new",
        name: "x",
        color: "nope",
        visibility: "space",
      },
    },
    { ...base, destination: { kind: "other" } },
  ])("rejects %j before touching the database", async (body) => {
    const response = await post(body)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: "INVALID_INPUT" })
  })
})
