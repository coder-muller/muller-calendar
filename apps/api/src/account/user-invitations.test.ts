import { describe, expect, test } from "bun:test"

import { mapUserInvitations, type UserInvitationRow } from "./user-invitations"

function row(overrides: Partial<UserInvitationRow>): UserInvitationRow {
  return {
    id: "inv-1",
    accessPreset: "basic",
    expiresAt: new Date("2026-12-09T12:00:00Z"),
    spaceId: "space-1",
    spaceName: "Estúdio Aurora",
    spaceLogo: "https://logo.example/a.svg",
    inviterName: "Ana",
    ...overrides,
  }
}

describe("mapUserInvitations", () => {
  test("shapes the contract: id, space, preset, inviterName, expiresAt", () => {
    expect(mapUserInvitations([row({})])).toEqual([
      {
        id: "inv-1",
        space: {
          id: "space-1",
          name: "Estúdio Aurora",
          logo: "https://logo.example/a.svg",
        },
        preset: "basic",
        inviterName: "Ana",
        expiresAt: new Date("2026-12-09T12:00:00Z"),
      },
    ])
  })

  test("carries full access and reads anything unknown as basic", () => {
    const result = mapUserInvitations([
      row({ id: "a", accessPreset: "full" }),
      row({ id: "b", accessPreset: "weird" }),
    ])
    expect(result.map((item) => item.preset)).toEqual(["full", "basic"])
  })

  test("a null logo stays null", () => {
    const [item] = mapUserInvitations([row({ spaceLogo: null })])
    expect(item?.space.logo).toBeNull()
  })

  test("lists the invitation closest to expiring first", () => {
    const result = mapUserInvitations([
      row({ id: "late", expiresAt: new Date("2026-12-09T12:00:00Z") }),
      row({ id: "soon", expiresAt: new Date("2026-12-03T12:00:00Z") }),
    ])
    expect(result.map((item) => item.id)).toEqual(["soon", "late"])
  })
})
