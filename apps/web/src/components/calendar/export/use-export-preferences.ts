import { useCallback, useRef, useState } from "react"

import {
  DEFAULT_EXPORT_PREFERENCES,
  EXPORT_FIELDS,
  exportPreferencesSchema,
  type ExportPreferences,
} from "@/lib/export/options"

const STORAGE_KEY = "muller-calendar.export.v1"

/** Fields are always kept once each, in the order files use. */
function normalize(preferences: ExportPreferences): ExportPreferences {
  const fields = EXPORT_FIELDS.filter((field) =>
    preferences.fields.includes(field)
  )
  return {
    ...preferences,
    fields: fields.length > 0 ? fields : DEFAULT_EXPORT_PREFERENCES.fields,
  }
}

/**
 * What was stored, laid over the defaults one choice at a time: a value that
 * no longer fits (an option that was removed) only loses itself, not the
 * rest. Never throws: private mode or garbage just give the defaults.
 */
function read(): ExportPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_EXPORT_PREFERENCES

    const stored: unknown = JSON.parse(raw)
    if (
      typeof stored !== "object" ||
      stored === null ||
      Array.isArray(stored)
    ) {
      return DEFAULT_EXPORT_PREFERENCES
    }

    const source = new Map(Object.entries(stored))
    const merged: Record<string, unknown> = { ...DEFAULT_EXPORT_PREFERENCES }
    for (const [key, schema] of Object.entries(exportPreferencesSchema.shape)) {
      let value = source.get(key)
      if (key === "fields" && Array.isArray(value)) {
        // A removed field only loses itself; none left means the defaults.
        const known = value.filter((field) =>
          EXPORT_FIELDS.some((item) => item === field)
        )
        value = known.length > 0 ? known : undefined
      }
      if (value !== undefined && schema.safeParse(value).success) {
        merged[key] = value
      }
    }

    const parsed = exportPreferencesSchema.safeParse(merged)
    return parsed.success ? normalize(parsed.data) : DEFAULT_EXPORT_PREFERENCES
  } catch {
    return DEFAULT_EXPORT_PREFERENCES
  }
}

function write(preferences: ExportPreferences) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences))
  } catch {
    // Private mode or a full quota: the choice just lasts this visit.
  }
}

/** The export choices that survive between visits (everything but period and calendars). */
export function useExportPreferences() {
  const [preferences, setPreferences] = useState(read)
  const latest = useRef(preferences)

  const update = useCallback((patch: Partial<ExportPreferences>) => {
    const next = normalize({ ...latest.current, ...patch })
    latest.current = next
    setPreferences(next)
    write(next)
  }, [])

  return [preferences, update] as const
}
