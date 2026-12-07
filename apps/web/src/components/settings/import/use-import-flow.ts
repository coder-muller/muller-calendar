import { writableCalendars } from "@/components/calendar/event-sheet/calendar-memory"
import { useCallback, useEffect, useMemo, useReducer, useRef } from "react"
import { useQueryClient } from "@tanstack/react-query"
import type { CalendarColor } from "api/calendar-shared"

import {
  flowReducer,
  initialFlowState,
} from "@/components/settings/import/flow-state"
import {
  checkErrorMessage,
  importErrorMessage,
  IMPORT_FALLBACK,
  isPermanentFailure,
  isServerTrouble,
  isSpaceChanged,
  READ_FALLBACK,
} from "@/components/settings/import/failures"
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
  findCreatedCalendar,
  isImportable,
  pickColor,
  takenCalendars,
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
import type { Calendar } from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"
import { keysForTopics } from "@/lib/realtime/invalidation"
import { SPACE_CHANGED_MESSAGE } from "@/lib/api"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import { toast } from "@/lib/toast"

/** Dry runs are the heavy ones; two at a time keeps the server calm. */
const limitDryRuns = createLimiter(2)

const NOT_A_CALENDAR_FILE: (name: string) => Failure = (name) => ({
  title: "Este arquivo não serve",
  body: `“${name}” não é um .zip nem um .ics. Envie o .zip baixado em Exportar, ou os arquivos .ics de dentro dele.`,
})

const REUSED_NOTICE =
  "Este calendário já tinha sido criado na tentativa anterior. Seguimos nele, sem duplicar."

/**
 * One row per .ics found. New calendars get the least used colour (every
 * calendar of the space counts, the holidays one too). Ids carry the pick
 * (`run`), so a late result of an earlier pick can never land in a row of
 * the next one.
 */
function makeRows(
  sources: readonly ImportSource[],
  calendars: readonly Calendar[],
  run: number
): ImportRow[] {
  const used = new Map<CalendarColor, number>()
  for (const calendar of calendars) {
    used.set(calendar.color, (used.get(calendar.color) ?? 0) + 1)
  }

  return sources.map((source, index) => {
    const color = pickColor(used)
    used.set(color, (used.get(color) ?? 0) + 1)
    return {
      id: `${run}:${index}:${source.name}`,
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

/** How measuring the plain file of one row went (for the error when none works). */
type BaseResult =
  | { ok: true }
  | {
      ok: false
      message: string
      serverTrouble: boolean
      spaceChanged: boolean
    }

/**
 * The whole import: reading what was picked, measuring each Google calendar
 * with a dry run, the choices of the review, and the sequential commit.
 * Every request names the space the import started in and carries the
 * signal of the current pick: starting over or leaving the page aborts what
 * is in flight and nothing new starts, and a result that still arrives is
 * dropped (`generation`).
 */
export function useImportFlow({
  calendars,
  canShare,
}: {
  calendars: readonly Calendar[]
  canShare: boolean
}) {
  const activeSpaceId = useActiveSpaceId()
  const queryClient = useQueryClient()
  const [state, dispatch] = useReducer(flowReducer, initialFlowState)
  // Bumped whenever the person starts over (and on unmount); late results
  // and loops compare against it.
  const generation = useRef(0)
  const controller = useRef(new AbortController())
  // The space of the current pick: a retry never lands in another one.
  const startedIn = useRef<string | null>(null)
  const lastFiles = useRef<readonly File[]>([])
  // Calendar ids of the space right before each row's latest commit try.
  const snapshots = useRef(new Map<string, ReadonlySet<string>>())
  const latest = useRef({ state, calendars, activeSpaceId })

  useEffect(() => {
    latest.current = { state, calendars, activeSpaceId }
  })

  const writable = useMemo(() => writableCalendars(calendars), [calendars])

  const spaceOf = useCallback(
    () => startedIn.current ?? latest.current.activeSpaceId,
    []
  )

  /** A new pick or a reset: everything of the old one is cancelled. */
  const begin = useCallback(() => {
    generation.current += 1
    controller.current.abort()
    controller.current = new AbortController()
    snapshots.current.clear()
    return generation.current
  }, [])

  useEffect(() => {
    // Strict mode runs the cleanup once before the page is really used.
    if (controller.current.signal.aborted) {
      controller.current = new AbortController()
    }
    return () => {
      generation.current += 1
      controller.current.abort()
    }
  }, [])

  const dryRun = useCallback(
    async (
      row: Pick<ImportRow, "id" | "ics">,
      destination: Destination,
      run: number
    ) => {
      const key = checkKey(destination)
      const { ics } = row
      if (ics === null || run !== generation.current) return undefined
      const { signal } = controller.current
      dispatch({ type: "check", id: row.id, key, check: { state: "pending" } })
      try {
        const report = await limitDryRuns(() =>
          requestImport({
            spaceId: spaceOf(),
            ics,
            dryRun: true,
            signal,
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
          check: { state: "failed", message: checkErrorMessage(error) },
        })
        return undefined
      }
    },
    [spaceOf]
  )

  /** The plain dry run of a file, then the one against its default calendar. */
  const measureBase = useCallback(
    async (row: ImportRow, run: number): Promise<BaseResult> => {
      const { ics } = row
      const stale: BaseResult = {
        ok: false,
        message: "",
        serverTrouble: false,
        spaceChanged: false,
      }
      if (ics === null || run !== generation.current) return stale
      const { signal } = controller.current
      dispatch({
        type: "check",
        id: row.id,
        key: BASE_CHECK,
        check: { state: "pending" },
      })
      try {
        const report = await limitDryRuns(() =>
          requestImport({ spaceId: spaceOf(), ics, dryRun: true, signal })
        )
        if (run !== generation.current) return stale
        const name = report.calendarName ?? row.fallbackName
        const destination = defaultDestination(report, writable, name)
        dispatch({
          type: "base",
          id: row.id,
          check: { state: "ready", report },
          destination,
          name,
        })
        // The default is a calendar that already holds some of it:
        // measure against that one before the review shows numbers.
        if (destination.kind === "existing") {
          await dryRun(row, destination, run)
        }
        return { ok: true }
      } catch (error) {
        if (run !== generation.current) return stale
        const message = checkErrorMessage(error)
        dispatch({
          type: "base",
          id: row.id,
          check: { state: "failed", message },
        })
        return {
          ok: false,
          message,
          serverTrouble: isServerTrouble(error),
          spaceChanged: isSpaceChanged(error),
        }
      }
    },
    [dryRun, spaceOf, writable]
  )

  const pickFiles = useCallback(
    (picked: readonly File[]) => {
      const first = picked[0]
      if (!first) return
      const current = latest.current.state
      // Calendars are being written: nothing can take their place now.
      if (
        current.stage === "importing" ||
        current.rows.some((row) => row.run.state === "importing")
      ) {
        return
      }
      const files = picked.filter((file) => /\.(zip|ics)$/i.test(file.name))

      if (files.length === 0) {
        // Something already on screen is not wiped by a wrong file.
        if (current.stage === "review" || current.stage === "done") {
          toast.error(
            `“${first.name}” não é um .zip nem um .ics. Seguimos com o que já está na tela.`
          )
          return
        }
        begin()
        dispatch({ type: "failed", failure: NOT_A_CALENDAR_FILE(first.name) })
        return
      }

      lastFiles.current = files
      startedIn.current = latest.current.activeSpaceId
      const run = begin()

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
        const rows = makeRows(sources, latest.current.calendars, run)
        dispatch({ type: "rows", rows })

        const results = await Promise.all(
          rows.map((row) =>
            row.ics === null
              ? Promise.resolve(undefined)
              : measureBase(row, run)
          )
        )
        if (run !== generation.current) return

        const failures = results.filter((result) => result?.ok === false)
        const spaceChanged = failures.some((result) => result.spaceChanged)
        const serverTrouble = failures.some((result) => result.serverTrouble)
        const message =
          failures.find((result) => result.message)?.message ??
          sources.find((source) => source.error)?.error ??
          READ_FALLBACK
        let failure: Failure
        if (spaceChanged) {
          failure = { title: "O espaço mudou", body: SPACE_CHANGED_MESSAGE }
        } else if (serverTrouble) {
          failure = {
            title: "Não foi possível falar com o servidor",
            body: "Confira a conexão e tente de novo.",
            retryable: true,
          }
        } else {
          failure = {
            title: "Não deu para ler este arquivo",
            body:
              sources.length === 1
                ? `${message} Envie o .zip baixado em Exportar, ou os arquivos .ics de dentro dele.`
                : "Nenhum dos arquivos parece uma exportação do Google Agenda. Envie o .zip baixado em Exportar, ou os arquivos .ics de dentro dele.",
          }
        }
        dispatch({ type: "reviewing", failure })
      })()
    },
    [begin, measureBase]
  )

  /** Read the same files again (the server could not be reached). */
  const retryRead = useCallback(() => {
    pickFiles(lastFiles.current)
  }, [pickFiles])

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
      if (row.checks[BASE_CHECK]?.state === "failed") {
        await measureBase(row, run)
        return
      }
      await dryRun(row, row.destination, run)
    },
    [dryRun, measureBase]
  )

  /**
   * Once the writing stops (done, failed or cut short), everything the
   * space shows may have changed: a lost answer may still have committed.
   */
  const invalidate = useCallback(() => {
    const spaceId = spaceOf()
    if (!spaceId) return
    for (const queryKey of keysForTopics(spaceId, ["calendars", "events"])) {
      void queryClient.invalidateQueries({ queryKey })
    }
  }, [queryClient, spaceOf])

  const commit = useCallback(
    async (row: ImportRow, run: number) => {
      const destination = destinationBody(row)
      const { ics } = row
      if (!destination || ics === null) return
      // Left or started over: nothing new is written.
      if (run !== generation.current) return
      const { signal } = controller.current
      snapshots.current.set(
        row.id,
        new Set(latest.current.calendars.map((calendar) => calendar.id))
      )
      dispatch({ type: "run", id: row.id, run: { state: "importing" } })
      try {
        const report = await requestImport({
          spaceId: spaceOf(),
          ics,
          dryRun: false,
          destination,
          signal,
        })
        if (run !== generation.current) return
        dispatch({
          type: "run",
          id: row.id,
          run: { state: "done", report },
        })
      } catch (error) {
        if (run !== generation.current) return
        dispatch({
          type: "run",
          id: row.id,
          run: {
            state: "failed",
            message: importErrorMessage(error, IMPORT_FALLBACK),
            retryable: !isPermanentFailure(error),
          },
        })
      }
    },
    [spaceOf]
  )

  const startImport = useCallback(() => {
    const targets = state.rows.filter(isImportable)
    if (targets.length === 0) return
    const run = generation.current
    dispatch({ type: "import-started", ids: targets.map((row) => row.id) })
    void (async () => {
      try {
        for (const row of targets) {
          // Left or started over: the ones that wait are not imported.
          if (run !== generation.current) break
          // One calendar at a time, on purpose: each commit is its own transaction.
          // oxlint-disable-next-line no-await-in-loop
          await commit(row, run)
        }
      } finally {
        invalidate()
        if (run === generation.current) dispatch({ type: "import-finished" })
      }
    })()
  }, [commit, invalidate, state.rows])

  /**
   * The calendar a "failed" try of a new calendar may have created (the
   * answer got lost, not the work). Calendars are listed again and only one
   * that appeared after this row's last try, goes to no other row, takes
   * events and has the row's name counts (see `findCreatedCalendar`).
   */
  const createdByEarlierTry = useCallback(
    async (row: ImportRow): Promise<string | null> => {
      const before = snapshots.current.get(row.id)
      if (!before) return null
      const key = queryKeys.calendars(spaceOf())
      try {
        await queryClient.refetchQueries({ queryKey: key, exact: true })
      } catch {
        return null
      }
      const fresh = queryClient.getQueryData<Calendar[]>(key) ?? []
      return findCreatedCalendar({
        calendars: fresh,
        before,
        taken: takenCalendars(latest.current.state.rows, row.id),
        writable: new Set(writableCalendars(fresh).map((entry) => entry.id)),
        name: row.newName,
      })
    },
    [queryClient, spaceOf]
  )

  /** Try a failed row again, without duplicating a calendar the last try made. */
  const retryImport = useCallback(
    async (row: ImportRow) => {
      const run = generation.current
      try {
        if (row.destination.kind === "new" && row.ics !== null) {
          dispatch({ type: "run", id: row.id, run: { state: "importing" } })
          const created = await createdByEarlierTry(row)
          if (run !== generation.current) return
          if (created) {
            dispatch({
              type: "reuse",
              id: row.id,
              calendarId: created,
              notice: REUSED_NOTICE,
            })
            await commit(
              {
                ...row,
                destination: { kind: "existing", calendarId: created },
                notice: REUSED_NOTICE,
              },
              run
            )
            return
          }
        }
        await commit(row, run)
      } finally {
        invalidate()
      }
    },
    [commit, createdByEarlierTry, invalidate]
  )

  /** A row that cannot go where it was sent: back to the review for it. */
  const reviseRow = useCallback(
    (row: ImportRow) => {
      dispatch({ type: "revise", id: row.id })
      const { destination } = row
      if (destination.kind !== "existing") return
      // A calendar made by an earlier try was never measured: do it now,
      // or the row would wait for numbers that never come.
      const check = row.checks[checkKey(destination)]
      if (check?.state === "ready" || check?.state === "pending") return
      void dryRun(row, destination, generation.current)
    },
    [dryRun]
  )

  const reset = useCallback(() => {
    begin()
    dispatch({ type: "reset" })
  }, [begin])

  const totals = useMemo(() => totalsOf(state.rows), [state.rows])
  /** A commit may be in flight: leaving would cut the import short. */
  const committing =
    state.stage === "importing" ||
    state.rows.some((row) => row.run.state === "importing")
  /** Any request in flight: nothing new is taken in meanwhile. */
  const busy =
    state.stage === "reading" ||
    committing ||
    state.rows.some((row) =>
      Object.values(row.checks).some((check) => check.state === "pending")
    )

  return {
    state,
    totals,
    busy,
    committing,
    writable,
    canShare,
    pickFiles,
    retryRead,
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
