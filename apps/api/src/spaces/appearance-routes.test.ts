import { describe, expect, test } from "bun:test"
import { Hono } from "hono"

import { handleError } from "../http/errors"
import { appearanceRoutes } from "./appearance-routes"
import type { SpaceContext, SpaceEnv } from "./context"
import type { PermissionMap } from "./shared"

function appFor(permissions: PermissionMap) {
  const app = new Hono<SpaceEnv>()
  app.onError(handleError)
  app.use(async (c, next) => {
    const space: SpaceContext = {
      organizationId: "space-1",
      memberId: "member-1",
      isOwner: false,
      permissions,
      calendarAccess: { full: true },
    }
    c.set("space", space)
    await next()
  })
  app.route("/appearance", appearanceRoutes)
  return app
}

function put(app: ReturnType<typeof appFor>, body: unknown) {
  return app.request("/appearance", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

describe("PUT /appearance", () => {
  test.each([
    { eventPalette: "neon" },
    {},
    { eventPalette: "vivid", name: "x" },
  ])("rejects %j before touching the database", async (body) => {
    const response = await put(appFor({ organization: ["update"] }), body)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: "INVALID_INPUT" })
  })

  test("needs the permission to edit the space", async () => {
    const response = await put(appFor({}), { eventPalette: "vivid" })
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ code: "FORBIDDEN" })
  })
})
