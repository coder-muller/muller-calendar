import { sql } from "drizzle-orm"
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"

import type { ActivityDetails } from "../../calendar/activity"
import type { RecurrenceRule } from "../../calendar/recurrence-rule"
import {
  CALENDAR_COLORS,
  CALENDAR_KINDS,
  CALENDAR_VISIBILITIES,
  EVENT_ACTIVITY_ACTIONS,
} from "../../calendar/shared"
import { SERIES_SCOPES } from "../../calendar/series"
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
 *
 * A recurring series is one row (the "master": its first occurrence plus
 * `recurrence`). One edited occurrence is an "override" row: a full event
 * with `seriesId` and `originalStart` (the occurrence it replaces) and no
 * rule of its own. `exdates` are the original starts cancelled on the master.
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
    /** Null for a single event or an override. */
    recurrence: jsonb("recurrence").$type<RecurrenceRule>(),
    /** IANA zone whose wall clock a timed series keeps; null for all-day. */
    timeZone: text("time_zone"),
    /** When the last occurrence ends; null with a rule = never ends. */
    recurrenceEndsAt: timestamp("recurrence_ends_at", { withTimezone: true }),
    exdates: timestamp("exdates", { withTimezone: true })
      .array()
      .notNull()
      .default(sql`'{}'::timestamptz[]`),
    seriesId: text("series_id").references((): AnyPgColumn => events.id, {
      onDelete: "cascade",
    }),
    originalStart: timestamp("original_start", { withTimezone: true }),
    /** Dedupe key of an imported event (iCal UID); null for events made here. */
    importKey: text("import_key"),
    /**
     * Title, description and links folded for search (lowercase, no Latin
     * accents), one per line; computed by the database (`calendar_event_search_text`
     * from the search migration), never written. Searched with `like`.
     */
    searchText: text("search_text").generatedAlwaysAs(
      sql`calendar_event_search_text("title", "description", "links")`
    ),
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
    // Masters of a window; most rows are not series. Its prefix also serves
    // lookups by `seriesId` through the unique index below.
    index("events_organizationId_startsAt_series_idx")
      .on(table.organizationId, table.startsAt)
      .where(sql`${table.recurrence} is not null`),
    uniqueIndex("events_seriesId_originalStart_unique").on(
      table.seriesId,
      table.originalStart
    ),
    // Importing the same file twice into one calendar adds nothing.
    uniqueIndex("events_calendarId_importKey_uidx")
      .on(table.calendarId, table.importKey)
      .where(sql`${table.importKey} is not null`),
    // Text search: trigrams of `searchText` (see `calendar/search.ts`).
    index("events_searchText_trgm_idx").using(
      "gin",
      table.searchText.op("gin_trgm_ops")
    ),
    check("events_ends_after_start", sql`${table.endsAt} > ${table.startsAt}`),
    check(
      "events_override_pair",
      sql`(${table.seriesId} is null) = (${table.originalStart} is null)`
    ),
    check(
      "events_override_has_no_rule",
      sql`${table.seriesId} is null or ${table.recurrence} is null`
    ),
    check(
      "events_timed_series_has_zone",
      sql`${table.recurrence} is null or ${table.allDay} or ${table.timeZone} is not null`
    ),
  ]
)

/**
 * What happened to an event, newest last. `eventId` is deliberately not a
 * foreign key: the history of a deleted event must survive it, so an undo can
 * put the event back with its history. A series is keyed by its master's id.
 * Rows of events gone for good are purged (see `purgeOrphans`).
 */
export const eventActivity = pgTable(
  "event_activity",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventId: text("event_id").notNull(),
    actorId: text("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    /** Set for series edits and deletes; null for a single event. */
    scope: text("scope"),
    /** Original start of the occurrence the action targeted, if any. */
    occurrence: timestamp("occurrence", { withTimezone: true }),
    details: jsonb("details")
      .$type<ActivityDetails>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    /** Moves when a quick follow-up edit is merged into the entry. */
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("eventActivity_eventId_createdAt_idx").on(
      table.eventId,
      table.createdAt
    ),
    index("eventActivity_organizationId_idx").on(table.organizationId),
    // Deletions by age: the candidates of `purgeOrphans`.
    index("eventActivity_deleted_idx")
      .on(table.organizationId, table.createdAt)
      .where(sql`${table.action} = 'deleted'`),
    // The history list: newest first by `updatedAt`.
    index("eventActivity_eventId_updatedAt_idx").on(
      table.eventId,
      table.updatedAt
    ),
    check(
      "event_activity_action_known",
      sql`${table.action} in (${sql.join(
        EVENT_ACTIVITY_ACTIONS.map((value) => sql.raw(`'${value}'`)),
        sql`, `
      )})`
    ),
    check(
      "event_activity_scope_known",
      sql`${table.scope} is null or ${table.scope} in (${sql.join(
        SERIES_SCOPES.map((value) => sql.raw(`'${value}'`)),
        sql`, `
      )})`
    ),
  ]
)
