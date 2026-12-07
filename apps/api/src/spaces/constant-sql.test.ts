import { describe, expect, test } from "bun:test"
import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"

import { calendarGrantsSql, parseGrants } from "../calendar/member-access"
import { visibleTo } from "../calendar/queries"
import { calendars, memberAccess, members } from "../db/schema"
import * as schema from "../db/schema"
import { anyOf } from "./db"

// Never connects: only builds SQL.
const db = drizzle({ client: postgres("postgres://x@localhost/x"), schema })

const restrictedTo = (ids: string[]) => ({
  userId: "u1",
  access: {
    full: false as const,
    levels: new Map(ids.map((id) => [id, "read" as const])),
  },
})

const visibleSql = (ids: string[]) =>
  db
    .select({ id: calendars.id })
    .from(calendars)
    .where(visibleTo("o", restrictedTo(ids)))
    .toSQL()

const anySql = (ids: string[]) =>
  db
    .select({ id: members.id })
    .from(members)
    .where(anyOf(members.id, ids))
    .toSQL()

const grantsSql = () =>
  db
    .select({
      grants: calendarGrantsSql({
        id: members.id,
        organizationId: members.organizationId,
        restricted: memberAccess.calendarsRestricted,
      }),
    })
    .from(members)
    .toSQL().sql

describe("constant SQL text", () => {
  test("visibleTo binds one array whatever is granted", () => {
    const none = visibleSql([])
    const one = visibleSql(["a"])
    const many = visibleSql(["a", "b", "c", "d"])
    expect(one.sql).toBe(none.sql)
    expect(many.sql).toBe(none.sql)
    expect(none.sql).toContain("= any(")
    expect(none.params).toContainEqual([])
    expect(many.params).toContainEqual(["a", "b", "c", "d"])
  })

  test("anyOf keeps one placeholder for any length", () => {
    expect(anySql([]).sql).toBe(anySql(["a", "b", "c"]).sql)
  })

  test("grants subquery is constant text", () => {
    expect(grantsSql()).toBe(grantsSql())
    expect(grantsSql()).toContain("jsonb_object_agg")
    expect(grantsSql()).toContain("'holidays'")
  })
})

describe("parseGrants", () => {
  test("reads an object or its JSON text and drops unknown levels", () => {
    expect(parseGrants({ a: "read", b: "write", c: "owner" })).toEqual({
      a: "read",
      b: "write",
    })
    expect(parseGrants('{"a":"write"}')).toEqual({ a: "write" })
  })

  test("null, junk and arrays grant nothing", () => {
    expect(parseGrants(null)).toEqual({})
    expect(parseGrants("nope")).toEqual({})
    expect(parseGrants(3)).toEqual({})
  })
})
