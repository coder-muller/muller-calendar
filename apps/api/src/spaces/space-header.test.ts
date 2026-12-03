import { describe, expect, test } from "bun:test"
import { Hono } from "hono"

import { ApiError, handleError } from "../http/errors"
import {
  assertSpaceUnchanged,
  requireSameSpace,
  SPACE_ID_HEADER,
} from "./space-header"

function changeOf(claimed: string | null | undefined, active: string | null) {
  try {
    assertSpaceUnchanged(claimed, active)
    return null
  } catch (error) {
    if (error instanceof ApiError) {
      return { status: error.status, code: error.code }
    }
    throw error
  }
}

describe("assertSpaceUnchanged", () => {
  test("passes without the header or when it matches", () => {
    expect(changeOf(undefined, "space-1")).toBeNull()
    expect(changeOf(null, null)).toBeNull()
    expect(changeOf("", "space-1")).toBeNull()
    expect(changeOf("space-1", "space-1")).toBeNull()
    expect(changeOf(" space-1 ", "space-1")).toBeNull()
  })

  test("answers 409 SPACE_CHANGED when the session moved on", () => {
    expect(changeOf("space-1", "space-2")).toEqual({
      status: 409,
      code: "SPACE_CHANGED",
    })
    // The session lost its space (removed, deleted): still a change.
    expect(changeOf("space-1", null)).toEqual({
      status: 409,
      code: "SPACE_CHANGED",
    })
  })
})

function appWith(activeOrganizationId: string | null) {
  const app = new Hono<{
    Variables: { session: { activeOrganizationId: string | null } }
  }>()
  app.onError(handleError)
  app.use(async (c, next) => {
    c.set("session", { activeOrganizationId })
    await next()
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- test double for the session variables the middleware reads
  app.use(requireSameSpace as never)
  app.get("/x", (c) => c.json({ ok: true }))
  return app
}

describe("requireSameSpace", () => {
  test("lets a matching or absent header through", async () => {
    const app = appWith("space-1")
    expect((await app.request("/x")).status).toBe(200)
    const ok = await app.request("/x", {
      headers: { [SPACE_ID_HEADER]: "space-1" },
    })
    expect(ok.status).toBe(200)
  })

  test("rejects a different space with the SPACE_CHANGED body", async () => {
    const response = await appWith("space-2").request("/x", {
      headers: { [SPACE_ID_HEADER]: "space-1" },
    })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: "SPACE_CHANGED" })
  })
})
