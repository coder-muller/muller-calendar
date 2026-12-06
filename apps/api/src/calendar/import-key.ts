import { sql } from "drizzle-orm"

/**
 * Value for `events.import_key` in an UPDATE that moves rows into `target`.
 * A row keeps its key unless `target` already holds that key (the same file
 * imported into two calendars), which the unique index would reject: then the
 * key is dropped and the event simply stops counting as imported. Evaluated
 * per row inside the same statement, so it cannot race the move.
 *
 * Only valid in `UPDATE events SET ...` (it refers to the updated row by name).
 */
export function importKeyAfterMove(target: string) {
  return sql`case when exists (select 1 from "events" as "held" where "held"."calendar_id" = ${target} and "held"."import_key" = "events"."import_key" and "held"."id" <> "events"."id") then null else "events"."import_key" end`
}
