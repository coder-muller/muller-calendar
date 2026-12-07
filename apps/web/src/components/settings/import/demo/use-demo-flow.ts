import { useCallback, useEffect, useMemo, useReducer, useRef } from "react"

import {
  flowReducer,
  type FlowState,
} from "@/components/settings/import/flow-state"
import {
  checkKey,
  isImportable,
  planOf,
  totalsOf,
} from "@/components/settings/import/plan"
import type { Destination, ImportRow } from "@/components/settings/import/types"
import type { ImportFlow } from "@/components/settings/import/use-import-flow"
import {
  DEMO_CALENDARS,
  demoReport,
} from "@/components/settings/import/demo/demo-data"

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * A fake `ImportFlow` over the same reducer as the real one: dry runs and
 * commits are timers instead of requests, so every step of the card can be
 * looked at with worst-case data. Development only.
 */
export function useDemoFlow(seed: FlowState): ImportFlow {
  const [state, dispatch] = useReducer(flowReducer, seed)
  const alive = useRef(true)
  const latest = useRef(state)

  useEffect(() => {
    latest.current = state
  })

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const setDestination = useCallback(
    (row: ImportRow, destination: Destination) => {
      dispatch({ type: "destination", id: row.id, destination })
      if (destination.kind !== "existing") return
      const key = checkKey(destination)
      if (row.checks[key]?.state === "ready") return
      dispatch({ type: "check", id: row.id, key, check: { state: "pending" } })
      void wait(900).then(() => {
        if (!alive.current) return
        const base = planOf(row)
        const events = base.state === "ready" ? base.report.total : 40
        dispatch({
          type: "check",
          id: row.id,
          key,
          check: {
            state: "ready",
            report: demoReport({
              events,
              alreadyImported: Math.floor(events / 3),
              created: events - Math.floor(events / 3),
            }),
          },
        })
      })
    },
    []
  )

  const commit = useCallback(async (row: ImportRow) => {
    dispatch({ type: "run", id: row.id, run: { state: "importing" } })
    await wait(900)
    if (!alive.current) return
    const plan = planOf(row)
    dispatch({
      type: "run",
      id: row.id,
      run: {
        state: "done",
        report: demoReport({
          events: plan.state === "ready" ? plan.create : 1,
          created: plan.state === "ready" ? plan.create : 1,
        }),
      },
    })
  }, [])

  const startImport = useCallback(() => {
    const targets = latest.current.rows.filter(isImportable)
    if (targets.length === 0) return
    dispatch({ type: "import-started", ids: targets.map((row) => row.id) })
    void (async () => {
      for (const [index, row] of targets.entries()) {
        // oxlint-disable-next-line no-await-in-loop
        await commit(row)
        // The second one hits a calendar limit, to look at the way back.
        if (index === 1 && alive.current) {
          dispatch({
            type: "run",
            id: row.id,
            run: {
              state: "failed",
              message:
                "Você atingiu o limite de calendários só seus. Exclua um para criar outro.",
              retryable: false,
            },
          })
        }
      }
      if (alive.current) dispatch({ type: "import-finished" })
    })()
  }, [commit])

  const totals = useMemo(() => totalsOf(state.rows), [state.rows])
  const committing =
    state.stage === "importing" ||
    state.rows.some((row) => row.run.state === "importing")

  return {
    state,
    totals,
    busy: state.stage === "reading" || committing,
    committing,
    writable: DEMO_CALENDARS,
    canShare: true,
    pickFiles: () => undefined,
    retryRead: () => undefined,
    setDestination,
    setName: (id, name) => dispatch({ type: "name", id, name }),
    retryCheck: async (row) => {
      dispatch({
        type: "check",
        id: row.id,
        key: checkKey(row.destination),
        check: { state: "pending" },
      })
      await wait(700)
      if (!alive.current) return
      dispatch({
        type: "base",
        id: row.id,
        check: { state: "ready", report: demoReport({ events: 77 }) },
      })
    },
    startImport,
    retryImport: commit,
    reviseRow: (row) => dispatch({ type: "revise", id: row.id }),
    reset: () => dispatch({ type: "reset" }),
  }
}
