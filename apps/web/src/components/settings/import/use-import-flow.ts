import { useCallback, useEffect, useMemo, useReducer, useRef } from "react"
import { useQueryClient } from "@tanstack/react-query"
import type { CalendarColor } from "api/calendar-shared"

import {
  flowReducer,
  initialFlowState,
} from "@/components/settings/import/flow-state"
import { nameFromFile } from "@/components/settings/import/format"
import {
  createLimiter,
  requestImport,
} from "@/components/settings/import/import-request"
import {
  BASE_CHECK,
  checkKey,
  clampName,
  defaultDestination,
  destinationBody,
  isImportable,
  pickColor,
  totalsOf,
} from "@/components/settings/import/plan"
import {
  readImportFiles,
  type ImportSource,
} from "@/components/settings/import/read-files"
import type {
  Destination,
  Failure,
  ImportRow,
} from "@/components/settings/import/types"
import { apiErrorMessage, isApiError } from "@/lib/api"
import type { Calendar } from "@/lib/calendar/types"
import { keysForTopics } from "@/lib/realtime/invalidation"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/** Dry runs are the heavy ones; two at a time keeps the server calm. */
const limitDryRuns = createLimiter(2)

const READ_FALLBACK = "Não deu para ler este arquivo. Tente de novo."
const IMPORT_FALLBACK = "Não deu para importar este calendário. Tente de novo."

const NOT_A_CALENDAR_FILE: (name: string) => Failure = (name) => ({
  title: "Este arquivo não serve",
  body: `“${name}” não é um .zip nem um .ics. Envie o .zip baixado em Exportar, ou os arquivos .ics de dentro dele.`,
})

/**
 * A failure that trying the same thing again cannot fix: the server refused
 * (a calendar limit, no permission, a calendar that cannot hold events).
 * Network trouble, a busy server and an expired session can be retried.
 */
export function isPermanentFailure(error: unknown): boolean {
  if (!isApiError(error)) return false
  const { status } = error
  return (
    status >= 400 &&
    status < 500 &&
    status !== 401 &&
    status !== 408 &&
    status !== 429
  )
}

const REUSED_NOTICE =
  "Este calendário já tinha sido criado na tentativa anterior. Seguimos nele, sem duplicar."

/** Calendars that take events from the person (never the holidays one). */
export function writableCalendars(calendars: readonly Calendar[]): Calendar[] {
  return calendars.filter(
    (calendar) => calendar.kind !== "holidays" && calendar.access === "write"
  )
}

function makeRows(
  sources: readonly ImportSource[],
  calendars: readonly Calendar[]
): ImportRow[] {
  const used = new Map<CalendarColor, number>()
  for (const calendar of calendars) {
    used.set(calendar.color, (used.get(calendar.color) ?? 0) + 1)
  }

  return sources.map((source, index) => {
    const color = pickColor(used)
    used.set(color, (used.get(color) ?? 0) + 1)
    return {
      id: `${index}:${source.name}`,
      fallbackName: nameFromFile(source.name),
      ics: source.ics,
      color,
      newName: clampName(nameFromFile(source.name)),
      destination: { kind: "new", visibility: "private" },
      checks: {
        [BASE_CHECK]:
          source.ics === null
            ? { state: "failed", message: source.error ?? READ_FALLBACK }
            : { state: "pending" },
      },
      run: { state: "idle" },
      notice: null,
    }
  })
}

/**
 * The whole import: reading what was picked, measuring each Google calendar
 * with a dry run, the choices of the review, and the sequential commit.
 * Every request names the space it was started in, and a result that arrives
 * after the person started over is dropped.
 */
export function useImportFlow({
  calendars,
  canShare,
}: {
  calendars: readonly Calendar[]
  canShare: boolean
}) {
  const spaceId = useActiveSpaceId()
  const queryClient = useQueryClient()
  const [state, dispatch] = useReducer(flowReducer, initialFlowState)
  // Bumped whenever the person starts over; late results compare against it.
  const generation = useRef(0)

  const writable = useMemo(() => writableCalendars(calendars), [calendars])

  useEffect(
    () => () => {
      generation.current += 1
    },
    []
  )

  const dryRun = useCallback(
    async (
      row: Pick<ImportRow, "id" | "ics">,
      destination: Destination,
      run: number
    ) => {
      const key = checkKey(destination)
      const { ics } = row
      if (ics === null) return undefined
      dispatch({ type: "check", id: row.id, key, check: { state: "pending" } })
      try {
        const report = await limitDryRuns(() =>
          requestImport({
            spaceId,
            ics,
            dryRun: true,
            destination:
              destination.kind === "existing"
                ? { kind: "existing", calendarId: destination.calendarId }
                : undefined,
          })
        )
        if (run !== generation.current) return undefined
        dispatch({
          type: "check",
          id: row.id,
          key,
          check: { state: "ready", report },
        })
        return report
      } catch (error) {
        if (run !== generation.current) return undefined
        dispatch({
          type: "check",
          id: row.id,
          key,
          check: {
            state: "failed",
            message: apiErrorMessage(error, READ_FALLBACK),
          },
        })
        return undefined
      }
    },
    [spaceId]
  )

  const pickFiles = useCallback(
    (picked: readonly File[]) => {
      const first = picked[0]
      if (!first) return
      const files = picked.filter((file) => /\.(zip|ics)$/i.test(file.name))
      generation.current += 1
      const run = generation.current

      if (files.length === 0) {
        dispatch({ type: "failed", failure: NOT_A_CALENDAR_FILE(first.name) })
        return
      }

      dispatch({
        type: "reading",
        label:
          files.length === 1
            ? (files[0]?.name ?? "")
            : `${files.length} arquivos`,
      })

      void (async () => {
        const sources = await readImportFiles(files)
        if (run !== generation.current) return
        const rows = makeRows(sources, calendars)
        dispatch({ type: "rows", rows })

        await Promise.all(
          rows.map(async (row) => {
            const { ics } = row
            if (ics === null) return
            try {
              const report = await limitDryRuns(() =>
                requestImport({ spaceId, ics, dryRun: true })
              )
              if (run !== generation.current) return
              const destination = defaultDestination(
                report,
                writable,
                report.calendarName ?? row.fallbackName
              )
              dispatch({
                type: "base",
                id: row.id,
                check: { state: "ready", report },
                destination,
                name: report.calendarName ?? row.fallbackName,
              })
              // The default is a calendar that already holds some of it:
              // measure against that one before the review shows numbers.
              if (destination.kind === "existing") {
                await dryRun(row, destination, run)
              }
            } catch (error) {
              if (run !== generation.current) return
              dispatch({
                type: "base",
                id: row.id,
                check: {
                  state: "failed",
                  message: apiErrorMessage(error, READ_FALLBACK),
                },
              })
            }
          })
        )
        if (run !== generation.current) return

        const message =
          sources.find((source) => source.error)?.error ?? READ_FALLBACK
        dispatch({
          type: "reviewing",
          failure: {
            title: "Não deu para ler este arquivo",
            body:
              sources.length === 1
                ? `${message} Envie o .zip baixado em Exportar, ou os arquivos .ics de dentro dele.`
                : "Nenhum dos arquivos parece uma exportação do Google Agenda. Envie o .zip baixado em Exportar, ou os arquivos .ics de dentro dele.",
          },
        })
      })()
    },
    [calendars, dryRun, spaceId, writable]
  )

  const setDestination = useCallback(
    (row: ImportRow, destination: Destination) => {
      dispatch({ type: "destination", id: row.id, destination })
      if (destination.kind !== "existing") return
      const existing = row.checks[checkKey(destination)]
      // Cached per row and destination: going back and forth costs nothing.
      if (existing?.state === "ready" || existing?.state === "pending") return
      void dryRun(row, destination, generation.current)
    },
    [dryRun]
  )

  const setName = useCallback((id: string, name: string) => {
    dispatch({ type: "name", id, name })
  }, [])

  /** Measure a row again (its file or its destination failed to). */
  const retryCheck = useCallback(
    async (row: ImportRow) => {
      const run = generation.current
      if (row.ics === null) return
      const base = row.checks[BASE_CHECK]
      if (base?.state === "failed") {
        const report = await dryRun(
          row,
          { kind: "new", visibility: "private" },
          run
        )
        if (report && run === generation.current) {
          const destination = defaultDestination(
            report,
            writable,
            report.calendarName ?? row.fallbackName
          )
          dispatch({
            type: "base",
            id: row.id,
            check: { state: "ready", report },
            destination,
            name: report.calendarName ?? row.fallbackName,
          })
          if (destination.kind === "existing") {
            await dryRun(row, destination, run)
          }
        }
        return
      }
      await dryRun(row, row.destination, run)
    },
    [dryRun, writable]
  )

  const invalidate = useCallback(() => {
    if (!spaceId) return
    for (const queryKey of keysForTopics(spaceId, ["calendars", "events"])) {
      void queryClient.invalidateQueries({ queryKey })
    }
  }, [queryClient, spaceId])

  const commit = useCallback(
    async (row: ImportRow) => {
      const destination = destinationBody(row)
      const { ics } = row
      if (!destination || ics === null) return
      dispatch({ type: "run", id: row.id, run: { state: "importing" } })
      try {
        const report = await requestImport({
          spaceId,
          ics,
          dryRun: false,
          destination,
        })
        dispatch({
          type: "run",
          id: row.id,
          run: { state: "done", report },
        })
        invalidate()
      } catch (error) {
        dispatch({
          type: "run",
          id: row.id,
          run: {
            state: "failed",
            message: apiErrorMessage(error, IMPORT_FALLBACK),
            retryable: !isPermanentFailure(error),
          },
        })
      }
    },
    [invalidate, spaceId]
  )

  const startImport = useCallback(() => {
    const targets = state.rows.filter(isImportable)
    if (targets.length === 0) return
    dispatch({ type: "import-started", ids: targets.map((row) => row.id) })
    void (async () => {
      for (const row of targets) {
        // One calendar at a time, on purpose: each commit is its own transaction.
        // oxlint-disable-next-line no-await-in-loop
        await commit(row)
      }
      dispatch({ type: "import-finished" })
    })()
  }, [commit, state.rows])

  /**
   * Try a failed row again. A new calendar may have been created by the try
   * that "failed" (the answer got lost, not the work), so the file is
   * measured again first: a calendar that now holds its events and was not
   * there at the review is where the retry goes. Nothing is duplicated.
   */
  const retryImport = useCallback(
    async (row: ImportRow) => {
      if (row.destination.kind !== "new" || row.ics === null) {
        await commit(row)
        return
      }
      const run = generation.current
      dispatch({ type: "run", id: row.id, run: { state: "importing" } })
      try {
        const report = await requestImport({
          spaceId,
          ics: row.ics,
          dryRun: true,
        })
        if (run !== generation.current) return
        const base = row.checks[BASE_CHECK]
        const before = new Set(
          base?.state === "ready"
            ? base.report.existingCalendars.map((entry) => entry.calendarId)
            : []
        )
        const created = report.existingCalendars.find(
          (entry) => !before.has(entry.calendarId)
        )
        if (!created) {
          await commit(row)
          return
        }
        invalidate()
        dispatch({
          type: "reuse",
          id: row.id,
          calendarId: created.calendarId,
          notice: REUSED_NOTICE,
        })
        await commit({
          ...row,
          destination: { kind: "existing", calendarId: created.calendarId },
          notice: REUSED_NOTICE,
        })
      } catch (error) {
        if (run !== generation.current) return
        dispatch({
          type: "run",
          id: row.id,
          run: {
            state: "failed",
            message: apiErrorMessage(error, IMPORT_FALLBACK),
            retryable: !isPermanentFailure(error),
          },
        })
      }
    },
    [commit, invalidate, spaceId]
  )

  /** A row that cannot go where it was sent: back to the review for it. */
  const reviseRow = useCallback((row: ImportRow) => {
    dispatch({ type: "revise", id: row.id })
  }, [])

  const reset = useCallback(() => {
    generation.current += 1
    dispatch({ type: "reset" })
  }, [])

  const totals = useMemo(() => totalsOf(state.rows), [state.rows])
  const busy =
    state.stage === "reading" ||
    state.stage === "importing" ||
    state.rows.some((row) => row.run.state === "importing")
  /** A commit may be in flight: leaving would cut the import short. */
  const committing =
    state.stage === "importing" ||
    state.rows.some((row) => row.run.state === "importing")

  return {
    state,
    totals,
    busy,
    committing,
    writable,
    canShare,
    pickFiles,
    setDestination,
    setName,
    retryCheck,
    startImport,
    retryImport,
    reviseRow,
    reset,
  }
}

export type ImportFlow = ReturnType<typeof useImportFlow>
