import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"

import { getEnv } from "../env"
import * as schema from "./schema"

function createDb() {
  // Better Auth tables stay timestamp without time zone; a UTC session keeps their DB defaults in UTC.
  const client = postgres(getEnv().DATABASE_URL, {
    connection: { TimeZone: "UTC" },
  })
  return drizzle({ client, schema })
}

let instance: ReturnType<typeof createDb> | undefined

/** Lazy singleton: importing the app must not open a database connection. */
export function getDb() {
  instance ??= createDb()
  return instance
}
