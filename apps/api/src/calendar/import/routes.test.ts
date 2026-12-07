import { describe, expect, test } from "bun:test"
import { Hono } from "hono"

import { handleError } from "../../http/errors"
import type { SpaceContext, SpaceEnv } from "../../spaces/context"
import type { Viewer } from "../access"
import { assertCanImportInto, importRoutes } from "./routes"
import { MAXIMUM_IMPORT_BODY_BYTES } from "./types"

function appFor() {
  const app = new Hono<SpaceEnv>()
  app.onError(handleError)
  app.use(async (c, next) => {
    const space: SpaceContext = {
      organizationId: "space-1",
      memberId: "member-1",
      isOwner: false,
      permissions: {},
      calendarAccess: { full: true },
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

describe("POST /imports/ics body size", () => {
  test("answers 413 past the import limit, after the space checks", async () => {
    const response = await appFor().request("/imports/ics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "x".repeat(MAXIMUM_IMPORT_BODY_BYTES + 1),
    })
    expect(response.status).toBe(413)
    expect(await response.json()).toMatchObject({ code: "PAYLOAD_TOO_LARGE" })
  })
})

describe("assertCanImportInto", () => {
  const shared = {
    id: "new-cal",
    visibility: "space",
    ownerId: null,
    createdBy: "u1",
  }
  const restricted: Viewer = {
    userId: "u1",
    permissions: {},
    access: { full: false, levels: new Map() },
  }

  test("refuses a new shared calendar the viewer's role does not reach", () => {
    expect(() => assertCanImportInto(shared, restricted)).toThrow(
      expect.objectContaining({ status: 403 })
    )
  })

  test("allows full access and the owner's own private calendar", () => {
    const full: Viewer = { ...restricted, access: { full: true } }
    expect(() => assertCanImportInto(shared, full)).not.toThrow()
    expect(() =>
      assertCanImportInto(
        { ...shared, visibility: "private", ownerId: "u1" },
        restricted
      )
    ).not.toThrow()
  })
})
