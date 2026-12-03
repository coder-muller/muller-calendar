import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"

import {
  CALENDAR_COLORS,
  CALENDAR_KINDS,
  CALENDAR_VISIBILITIES,
} from "../../calendar/shared"
import { organizations, users } from "./auth"

/**
 * A calendar belongs to a space. `visibility` is "space" (everyone in it) or
 * "private" (only `ownerId`); it is fixed at creation, so `ownerId` is set
 * exactly for private calendars.
 */
export const calendars = pgTable(
  "calendars",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull(),
    visibility: text("visibility").notNull(),
    /** "holidays" calendars generate their events on read (see `kind`). */
    kind: text("kind").notNull().default("standard"),
    /** The enabled holiday categories; set exactly for kind "holidays". */
    holidayCategories: text("holiday_categories").array(),
    ownerId: text("owner_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("calendars_organizationId_createdAt_idx").on(
      table.organizationId,
      table.createdAt
    ),
    // Cleaning up a person's private calendars when they leave.
    index("calendars_ownerId_idx").on(table.ownerId),
    check(
      "calendars_owner_matches_visibility",
      sql`(${table.visibility} = 'private') = (${table.ownerId} is not null)`
    ),
    check(
      "calendars_visibility_known",
      sql`${table.visibility} in (${sql.join(
        CALENDAR_VISIBILITIES.map((value) => sql.raw(`'${value}'`)),
        sql`, `
      )})`
    ),
    check(
      "calendars_kind_known",
      sql`${table.kind} in (${sql.join(
        CALENDAR_KINDS.map((value) => sql.raw(`'${value}'`)),
        sql`, `
      )})`
    ),
    check(
      "calendars_holiday_categories_match_kind",
      sql`(${table.kind} = 'holidays') = (${table.holidayCategories} is not null)`
    ),
    // Everyone in the space sees holidays, so it can never be private.
    check(
      "calendars_holidays_are_shared",
      sql`${table.kind} <> 'holidays' or ${table.visibility} = 'space'`
    ),
    // At most one holidays calendar per space (also the race backstop).
    uniqueIndex("calendars_organizationId_holidays_uidx")
      .on(table.organizationId)
      .where(sql`${table.kind} = 'holidays'`),
    check(
      "calendars_color_known",
      sql`${table.color} in (${sql.join(
        CALENDAR_COLORS.map((value) => sql.raw(`'${value}'`)),
        sql`, `
      )})`
    ),
  ]
)

/** A person's own "hide this calendar" choice; no row means shown. */
export const calendarPreferences = pgTable(
  "calendar_preferences",
  {
    calendarId: text("calendar_id")
      .notNull()
      .references(() => calendars.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    hidden: boolean("hidden").notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.calendarId, table.userId] }),
    index("calendarPreferences_userId_idx").on(table.userId),
  ]
)

/**
 * All-day events are stored as UTC midnight of the first day up to UTC
 * midnight of the day after the last one (end exclusive), like timed events.
 */
export const events = pgTable(
  "events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    calendarId: text("calendar_id")
      .notNull()
      .references(() => calendars.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    allDay: boolean("all_day").notNull().default(false),
    /** Video-call and other http(s) links, validated on write. */
    links: text("links")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // Range queries: one space, overlapping a window.
    index("events_organizationId_startsAt_endsAt_idx").on(
      table.organizationId,
      table.startsAt,
      table.endsAt
    ),
    index("events_calendarId_idx").on(table.calendarId),
    check("events_ends_after_start", sql`${table.endsAt} > ${table.startsAt}`),
  ]
)
