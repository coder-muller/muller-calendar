import { BASE_CHECK, clampName } from "@/components/settings/import/plan"
import type {
  Check,
  Destination,
  Failure,
  ImportRow,
  ImportStage,
  Run,
} from "@/components/settings/import/types"

export type FlowState = {
  stage: ImportStage
  /** What was picked, for the reading line. */
  fileLabel: string
  rows: ImportRow[]
  /** The rows of the import that is running (or ran last), in order. */
  batch: readonly string[]
  failure: Failure | null
}

export const initialFlowState: FlowState = {
  stage: "empty",
  fileLabel: "",
  rows: [],
  batch: [],
  failure: null,
}

export type FlowAction =
  | { type: "reading"; label: string }
  | { type: "failed"; failure: Failure }
  | { type: "rows"; rows: ImportRow[] }
  /** The plain dry run of a file came back. */
  | {
      type: "base"
      id: string
      check: Check
      destination?: Destination
      name?: string
    }
  /** Every file was measured: on to the review (or to the error, if none works). */
  | { type: "reviewing"; failure: Failure }
  | { type: "destination"; id: string; destination: Destination }
  | { type: "name"; id: string; name: string }
  | { type: "check"; id: string; key: string; check: Check }
  | { type: "import-started"; ids: readonly string[] }
  | { type: "run"; id: string; run: Run }
  /** The file's calendar was already created by an earlier try: go on in it. */
  | { type: "reuse"; id: string; calendarId: string; notice: string }
  /** Back to the review to pick another destination for one failed row. */
  | { type: "revise"; id: string }
  | { type: "import-finished" }
  | { type: "reset" }

function patch(
  rows: readonly ImportRow[],
  id: string,
  change: (row: ImportRow) => ImportRow
): ImportRow[] {
  return rows.map((row) => (row.id === id ? change(row) : row))
}

function queued(row: ImportRow): ImportRow {
  return { ...row, run: { state: "queued" } }
}

export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case "reading":
      return {
        stage: "reading",
        fileLabel: action.label,
        rows: [],
        batch: [],
        failure: null,
      }
    case "failed":
      return { ...state, stage: "error", rows: [], failure: action.failure }
    case "rows":
      return { ...state, rows: action.rows }
    case "base":
      return {
        ...state,
        rows: patch(state.rows, action.id, (row) => ({
          ...row,
          checks: { ...row.checks, [BASE_CHECK]: action.check },
          destination: action.destination ?? row.destination,
          newName:
            action.name === undefined ? row.newName : clampName(action.name),
        })),
      }
    case "reviewing": {
      const usable = state.rows.some(
        (row) => row.checks[BASE_CHECK]?.state === "ready"
      )
      return usable
        ? { ...state, stage: "review" }
        : { ...state, stage: "error", rows: [], failure: action.failure }
    }
    case "destination":
      return {
        ...state,
        rows: patch(state.rows, action.id, (row) => ({
          ...row,
          destination: action.destination,
          // A new destination answers the failure that sent the row back.
          run: row.run.state === "failed" ? { state: "idle" } : row.run,
        })),
      }
    case "name":
      return {
        ...state,
        rows: patch(state.rows, action.id, (row) => ({
          ...row,
          newName: action.name,
        })),
      }
    case "check":
      return {
        ...state,
        rows: patch(state.rows, action.id, (row) => ({
          ...row,
          checks: { ...row.checks, [action.key]: action.check },
        })),
      }
    case "import-started":
      return {
        ...state,
        stage: "importing",
        // The rows that go, plus the ones an earlier round already imported.
        rows: state.rows
          .filter(
            (row) => action.ids.includes(row.id) || row.run.state === "done"
          )
          .map((row) => (action.ids.includes(row.id) ? queued(row) : row)),
        batch: action.ids,
      }
    case "run":
      return {
        ...state,
        rows: patch(state.rows, action.id, (row) => ({
          ...row,
          run: action.run,
        })),
      }
    case "reuse":
      return {
        ...state,
        rows: patch(state.rows, action.id, (row) => ({
          ...row,
          destination: { kind: "existing", calendarId: action.calendarId },
          notice: action.notice,
        })),
      }
    case "revise":
      return {
        ...state,
        stage: "review",
        rows: patch(state.rows, action.id, (row) => ({
          ...row,
          run: { state: "idle" },
          notice: null,
        })),
      }
    case "import-finished":
      return { ...state, stage: "done" }
    case "reset":
      return initialFlowState
    default:
      return state
  }
}
