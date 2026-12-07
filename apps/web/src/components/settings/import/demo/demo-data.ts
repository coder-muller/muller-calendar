import type {
  ImportReport,
  ImportSkipReason,
  ImportSkipped,
} from "api/calendar-import"
import { IMPORT_SKIP_REASONS } from "api/calendar-import"
import { CALENDAR_COLORS } from "api/calendar-shared"

import type { FlowState } from "@/components/settings/import/flow-state"
import { BASE_CHECK } from "@/components/settings/import/plan"
import type { ImportRow, Run } from "@/components/settings/import/types"
import type { Calendar } from "@/lib/calendar/types"

/** Development only (nothing here is reachable from a production build). */
export const DEMO_SCENARIOS = [
  { id: "review", label: "Pior caso: revisão" },
  { id: "one", label: "1 evento" },
  { id: "empty", label: "0 eventos" },
  { id: "reading", label: "Lendo" },
  { id: "importing", label: "Importando" },
  { id: "done", label: "Resultado" },
  { id: "error", label: "Erro" },
] as const
export type DemoScenario = (typeof DEMO_SCENARIOS)[number]["id"]

const LONG_NAME =
  "Departamento de Planejamento Estratégico e Relacionamento Institucional com Parceiros das Regiões Sul e Sudeste (compartilhado)"
const UNBREAKABLE_FILE = "familia_e_amigos_calendario_compartilhado"
const LONG_FILE_LABEL =
  "exportacao-google-agenda-completa-2005-2026-versao-final-v12.zip"

const LONG_TITLE =
  "Reunião trimestral de alinhamento com todos os times de produto, engenharia, design e operações — sala 4B, 3º andar"
const TITLES = [
  LONG_TITLE,
  "🎂 Aniversário da Ana 🎉🎈",
  "日本語のカレンダー — 仕事の打ち合わせ",
  "اجتماع الفريق الأسبوعي",
  "Consulta — Dr. Wiśniewska-Kowalczyk",
  "Café",
  "https://meet.google.com/abc-defg-hij?authuser=0&hs=122&pli=1",
]

function skippedItems(count: number): ImportSkipped[] {
  return Array.from({ length: count }, (_, index) => ({
    title: TITLES[index % TITLES.length] ?? "Evento",
    start:
      index % 7 === 0
        ? null
        : index % 3 === 0
          ? `2021-0${(index % 9) + 1}-1${index % 9}T13:30:00.000Z`
          : `20${10 + (index % 16)}-0${(index % 9) + 1}-1${index % 9}`,
    reason:
      IMPORT_SKIP_REASONS[index % IMPORT_SKIP_REASONS.length] ??
      ("invalid_time" satisfies ImportSkipReason),
    detail: "FREQ=MONTHLY;BYSETPOS=-1;BYDAY=MO,TU,WE,TH,FR",
  }))
}

type ReportInput = Partial<ImportReport> & { events?: number }

export function demoReport(input: ReportInput = {}): ImportReport {
  const { events = 120, ...rest } = input
  return {
    calendarName: "Trabalho",
    total: events,
    created: events,
    alreadyImported: 0,
    skipped: [],
    skippedCount: 0,
    cancelled: 0,
    adjustments: {
      titleTruncated: 0,
      descriptionTruncated: 0,
      linksDropped: 0,
      durationExtended: 0,
    },
    range: events > 0 ? { first: "2019-01-14", last: "2026-12-18" } : null,
    existingCalendars: [],
    calendarId: null,
    ...rest,
  }
}

export const DEMO_CALENDARS: Calendar[] = [
  {
    id: "demo-1",
    name: "Pessoal",
    color: "blue",
    visibility: "private",
    kind: "standard",
    isMine: true,
    hidden: false,
    canEdit: true,
    canDelete: true,
    access: "write",
  },
  {
    id: "demo-2",
    name: "Calendário compartilhado da equipe de planejamento estratégico",
    color: "green",
    visibility: "space",
    kind: "standard",
    isMine: true,
    hidden: false,
    canEdit: true,
    canDelete: true,
    access: "write",
  },
  {
    id: "demo-3",
    name: "🎂 Aniversários 🎉",
    color: "rose",
    visibility: "space",
    kind: "standard",
    isMine: false,
    hidden: false,
    canEdit: true,
    canDelete: false,
    access: "write",
  },
]

type RowSeed = {
  name: string | null
  file?: string
  report?: Partial<ImportReport> & { events?: number }
  failed?: string
  run?: Run
  existing?: boolean
}

function row(index: number, seed: RowSeed): ImportRow {
  const fallbackName = seed.file ?? `calendario-${index + 1}`
  const color = CALENDAR_COLORS[index % CALENDAR_COLORS.length] ?? "blue"
  const report = demoReport({ calendarName: seed.name, ...seed.report })
  return {
    id: `${index}:${fallbackName}`,
    fallbackName,
    ics: seed.failed === "unreadable" ? null : "BEGIN:VCALENDAR",
    color,
    newName: (seed.name ?? fallbackName).slice(0, 60),
    destination: seed.existing
      ? { kind: "existing", calendarId: "demo-2" }
      : { kind: "new", visibility: "private" },
    checks: {
      [BASE_CHECK]: seed.failed
        ? {
            state: "failed",
            message:
              seed.failed === "unreadable"
                ? "Não deu para ler este arquivo. Tente de novo."
                : seed.failed,
          }
        : { state: "ready", report },
      ...(seed.existing
        ? { "existing:demo-2": { state: "ready" as const, report } }
        : {}),
    },
    run: seed.run ?? { state: "idle" },
    notice: null,
  }
}

const BIG_SKIPS = skippedItems(200)

const SEEDS: RowSeed[] = [
  { name: LONG_NAME, report: { events: 842 } },
  {
    name: null,
    file: UNBREAKABLE_FILE,
    report: { events: 31, calendarName: null },
  },
  {
    name: "Reuniões recorrentes",
    existing: true,
    report: {
      events: 15000,
      alreadyImported: 12000,
      created: 3000,
      range: { first: "2005-03-01", last: "2026-12-31" },
      skipped: BIG_SKIPS,
      skippedCount: 10000,
      existingCalendars: [
        { calendarId: "demo-2", count: 12000 },
        { calendarId: "demo-1", count: 1 },
      ],
    },
  },
  { name: "Sem eventos", report: { events: 0 } },
  {
    name: "Um só",
    report: { events: 1, range: { first: "2026-12-24", last: "2026-12-24" } },
  },
  {
    name: "🎂 Aniversários 🎉",
    report: { events: 64, skipped: skippedItems(4), skippedCount: 4 },
  },
  { name: "日本語のカレンダー — 仕事", report: { events: 18 } },
  { name: "تقويم العمل", report: { events: 205 } },
  {
    name: "Aula de Violão",
    failed:
      "Não deu para ler este arquivo. O arquivo parece cortado no meio de um evento, em um trecho que não dá para recuperar. Tente de novo.",
  },
  { name: "Arquivo ilegível", failed: "unreadable" },
  ...Array.from({ length: 10 }, (_, index) => ({
    name: `Calendário de teste ${index + 1}`,
    report: { events: (index + 1) * 137 },
  })),
]

function runFor(index: number, total: number): Run {
  const adjusted = demoReport({
    events: 15000,
    created: 14980,
    alreadyImported: 20,
    skipped: BIG_SKIPS,
    skippedCount: 10000,
    cancelled: 2100,
    adjustments: {
      titleTruncated: 3,
      descriptionTruncated: 1204,
      linksDropped: 77,
      durationExtended: 1,
    },
  })
  if (index === 0) return { state: "done", report: adjusted }
  if (index === 1) {
    return {
      state: "failed",
      message:
        "Você atingiu o limite de calendários só seus. Exclua um para criar outro.",
      retryable: false,
    }
  }
  if (index === 2) {
    return {
      state: "failed",
      message: "Não deu para importar este calendário. Tente de novo.",
      retryable: true,
    }
  }
  if (index === 3) {
    return {
      state: "done",
      report: demoReport({
        events: 1,
        created: 1,
        skipped: skippedItems(3),
        skippedCount: 3,
      }),
    }
  }
  if (index === total - 1) return { state: "importing" }
  return {
    state: "done",
    report: demoReport({ events: (index + 1) * 53, created: (index + 1) * 53 }),
  }
}

export function demoState(scenario: DemoScenario): FlowState {
  const all = SEEDS.map((seed, index) => row(index, seed))
  const base = { fileLabel: LONG_FILE_LABEL, failure: null, batch: [] }

  switch (scenario) {
    case "one":
      return {
        ...base,
        stage: "review",
        fileLabel: "Pessoal.ics",
        rows: [row(0, { name: "Pessoal", report: { events: 1 } })],
      }
    case "empty":
      return {
        ...base,
        stage: "review",
        fileLabel: "Vazio.ics",
        rows: [row(0, { name: "Vazio", report: { events: 0 } })],
      }
    case "reading":
      return { ...base, stage: "reading", rows: [] }
    case "importing": {
      const rows = all
        .filter(
          (item) =>
            item.ics !== null && item.checks[BASE_CHECK]?.state === "ready"
        )
        // oxlint-disable-next-line oxc/no-map-spread -- demo fixtures
        .map((item, index, list) => ({
          ...item,
          run:
            index < 3
              ? runFor(3 + index, list.length)
              : index === 3
                ? ({ state: "importing" } as const)
                : ({ state: "queued" } as const),
        }))
      return {
        ...base,
        stage: "importing",
        rows,
        batch: rows.map((item) => item.id),
      }
    }
    case "done": {
      const rows = all.map((item, index) => ({
        ...item,
        run: runFor(index, all.length),
        notice:
          index === 5
            ? "Este calendário já tinha sido criado na tentativa anterior. Seguimos nele, sem duplicar."
            : null,
      }))
      // Nothing is left importing in the final result.
      // oxlint-disable-next-line oxc/no-map-spread -- demo fixtures
      const settled = rows.map((item) =>
        item.run.state === "importing"
          ? { ...item, run: runFor(4, rows.length) }
          : item
      )
      return { ...base, stage: "done", rows: settled, batch: [] }
    }
    case "error":
      return {
        ...base,
        stage: "error",
        rows: [],
        failure: {
          title: "Não deu para ler este arquivo",
          body: `“${LONG_FILE_LABEL}” não é um .zip nem um .ics. Envie o .zip baixado em Exportar, ou os arquivos .ics de dentro dele.`,
        },
      }
    default:
      return { ...base, stage: "review", rows: all }
  }
}
