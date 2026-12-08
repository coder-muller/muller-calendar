import { sql } from "drizzle-orm"
import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"

import { organizations, users } from "./auth"
import { calendars } from "./calendar"

/**
 * An event template of a space: a title (which may hold `{Campo}` markers the
 * client fills in), a description and a default shared calendar. The server
 * stores text and never parses the markers.
 */
export const eventTemplates = pgTable(
  "event_templates",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    /** A shared regular calendar; cleared when that calendar is deleted. */
    calendarId: text("calendar_id").references(() => calendars.id, {
      onDelete: "set null",
    }),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedBy: text("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    useCount: integer("use_count").notNull().default(0),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // One name per space, however it is capitalized.
    uniqueIndex("eventTemplates_organizationId_name_idx").on(
      table.organizationId,
      sql`lower(${table.name})`
    ),
    // Clearing the calendar of its templates when it is deleted.
    index("eventTemplates_calendarId_idx").on(table.calendarId),
  ]
)
