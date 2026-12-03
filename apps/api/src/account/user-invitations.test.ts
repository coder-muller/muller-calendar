import { describe, expect, test } from "bun:test"

import {
  mapUserInvitations,
  roleLabelKey,
  type UserInvitationRow,
} from "./user-invitations"

function row(overrides: Partial<UserInvitationRow>): UserInvitationRow {
  return {
    id: "inv-1",
    role: "member",
    expiresAt: new Date("2026-12-09T12:00:00Z"),
    spaceId: "space-1",
    spaceName: "Estúdio Aurora",
    spaceLogo: "https://logo.example/a.svg",
    inviterName: "Ana",
    ...overrides,
  }
}

describe("mapUserInvitations", () => {
  test("shapes the contract: id, space, roleLabel, inviterName, expiresAt", () => {
    const labels = new Map([[roleLabelKey("space-1", "member"), "Membro"]])
    expect(mapUserInvitations([row({})], labels)).toEqual([
      {
        id: "inv-1",
        space: {
          id: "space-1",
          name: "Estúdio Aurora",
          logo: "https://logo.example/a.svg",
        },
        roleLabel: "Membro",
        inviterName: "Ana",
        expiresAt: new Date("2026-12-09T12:00:00Z"),
      },
    ])
  })

  test("reads custom role labels per space", () => {
    const labels = new Map([
      [roleLabelKey("space-1", "editor-x1"), "Editor"],
      [roleLabelKey("space-2", "editor-x1"), "Revisor"],
    ])
    const result = mapUserInvitations(
      [
        row({ id: "a", role: "editor-x1" }),
        row({ id: "b", role: "editor-x1", spaceId: "space-2" }),
      ],
      labels
    )
    expect(result.map((item) => item.roleLabel)).toEqual(["Editor", "Revisor"])
  })

  test("falls back to the key for a removed role, and joins several", () => {
    const labels = new Map([
      [roleLabelKey("space-1", "admin"), "Administrador"],
    ])
    const [item] = mapUserInvitations([row({ role: "admin,gone-1" })], labels)
    expect(item?.roleLabel).toBe("Administrador, gone-1")
  })

  test("a missing role reads as empty and a null logo stays null", () => {
    const [item] = mapUserInvitations(
      [row({ role: null, spaceLogo: null })],
      new Map()
    )
    expect(item?.roleLabel).toBe("")
    expect(item?.space.logo).toBeNull()
  })

  test("lists the invitation closest to expiring first", () => {
    const result = mapUserInvitations(
      [
        row({ id: "late", expiresAt: new Date("2026-12-09T12:00:00Z") }),
        row({ id: "soon", expiresAt: new Date("2026-12-03T12:00:00Z") }),
      ],
      new Map()
    )
    expect(result.map((item) => item.id)).toEqual(["soon", "late"])
  })
})
