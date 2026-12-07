import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"

import { getEnv } from "../env"
import * as schema from "./schema"

function createDb() {
  // Better Auth tables stay timestamp without time zone; a UTC session keeps their DB defaults in UTC.
  const client = postgres(getEnv().DATABASE_URL, {
    connection: { TimeZone: "UTC" },
    // Explicit instead of library defaults. Postgres allows 100 connections
    // by default and the realtime listener holds one more; 10 per process
    // was as fast as 5 and 20 under 20 clients: the load is CPU, not the pool.
    max: 10,
    // Seconds. Idle connections are released after a minute; a dead server
    // fails a connect after 10 s instead of the default 30.
    idle_timeout: 60,
    connect_timeout: 10,
  })
  return drizzle({ client, schema })
}

let instance: ReturnType<typeof createDb> | undefined

/** Lazy singleton: importing the app must not open a database connection. */
export function getDb() {
  instance ??= createDb()
  return instance
}
