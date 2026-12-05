/**
 * Test helper: runs `run` with the process in another time zone (Bun honours
 * `process.env.TZ` changes at run time), so a test means the same on any
 * machine, and puts the previous zone back afterwards. The zone is restored
 * by name, never by deleting the variable: Bun stops following `TZ` once it
 * has been deleted.
 */
export function inZone<T>(zone: string, run: () => T): T {
  const previous = Intl.DateTimeFormat().resolvedOptions().timeZone
  process.env.TZ = zone
  try {
    return run()
  } finally {
    process.env.TZ = previous
  }
}

export const SAO_PAULO = "America/Sao_Paulo"
export const NEW_YORK = "America/New_York"
