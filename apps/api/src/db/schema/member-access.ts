import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core"

import { CALENDAR_ACCESS_LEVELS } from "../../calendar/shared"
import type { PermissionMap } from "../../spaces/shared"
import { members, organizations } from "./auth"
import { calendars } from "./calendar"

/**
 * What one member may do in a space, apart from the fixed owner (who needs no
 * row). A member with no row is "Básico": no permissions, every shared
 * calendar. Kept out of `auth.ts`, which `auth:generate` overwrites.
 */
export const memberAccess = pgTable(
  "member_access",
  {
    memberId: text("member_id")
      .primaryKey()
      .references(() => members.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** The permission catalog entries held; sanitized again on every read. */
    permissions: jsonb("permissions")
      .$type<PermissionMap>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /**
     * False reaches every shared calendar, future ones included; true only
     * the ones in `member_calendar_access` (deny by default).
     */
    calendarsRestricted: boolean("calendars_restricted")
      .notNull()
      .default(false),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("memberAccess_organizationId_idx").on(table.organizationId)]
)

/** What a restricted member reaches in a shared calendar; no row = hidden. */
export const memberCalendarAccess = pgTable(
  "member_calendar_access",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    calendarId: text("calendar_id")
      .notNull()
      .references(() => calendars.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    level: text("level").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.memberId, table.calendarId] }),
    index("memberCalendarAccess_calendarId_idx").on(table.calendarId),
    index("memberCalendarAccess_organizationId_idx").on(table.organizationId),
    check(
      "member_calendar_access_level_known",
      sql`${table.level} in (${sql.join(
        CALENDAR_ACCESS_LEVELS.map((value) => sql.raw(`'${value}'`)),
        sql`, `
      )})`
    ),
  ]
)
