import { useEffect, useMemo, useRef, useState } from "react"

import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { SegmentedControl } from "@/components/calendar/toolbar/segmented-control"
import type { SegmentOption } from "@/components/calendar/toolbar/segmented-control"
import { useToday } from "@/components/calendar/use-calendar-nav"
import type { CalendarNav } from "@/components/calendar/use-calendar-nav"
import { useCalendars } from "@/lib/calendar/queries"
import type { Calendar } from "@/lib/calendar/types"
import { buildExportDocument } from "@/lib/export/model"
import { exportFileName } from "@/lib/export/file-name"
import {
  generateExportFile,
  preloadExportRenderer,
} from "@/lib/export/generate"
import {
  EXPORT_FIELDS,
  EXPORT_FORMATS,
  EXPORT_FORMAT_COPY,
  EXPORT_GROUPING_COPY,
  EXPORT_LAYOUT_COPY,
  EXPORT_MULTI_DAY_COPY,
  EXPORT_ORIENTATION_COPY,
  EXPORT_PERIOD_PRESET_COPY,
  type ExportFormat,
  type ExportOptions,
  type ExportPeriodPreset,
} from "@/lib/export/options"
import { checkPeriod, describePeriod, resolvePeriod } from "@/lib/export/period"
import type { PeriodContext } from "@/lib/export/period"
import { saveFile } from "@/lib/export/save-file"
import { useCurrentSpace } from "@/lib/spaces/queries"
import { toast } from "@/lib/toast"

import { CalendarsPage } from "./calendars-page"
import {
  FieldsPage,
  GroupingPage,
  LayoutPage,
  MultiDayPage,
  OrientationPage,
} from "./choice-pages"
import { useExportPanel } from "./export-panel-context"
import { ExportFooter } from "./export-footer"
import { ExportSheet, type ExportSheetPage } from "./export-sheet"
import {
  SettingsGroup,
  SettingsRow,
  SettingsSwitchRow,
} from "./export-settings"
import { PeriodPage, describePeriodShort } from "./period-page"
import { useExportData } from "./use-export-data"
import { useExportPreferences } from "./use-export-preferences"

const NO_CALENDARS: Calendar[] = []

const FORMAT_OPTIONS: readonly SegmentOption<ExportFormat>[] =
  EXPORT_FORMATS.map((format) => ({
    value: format,
    label: EXPORT_FORMAT_COPY[format].label,
  }))

type PeriodChoice = {
  preset: ExportPeriodPreset
  /** The typed days, only with "custom". */
  custom?: { from: string; to: string }
}

const VIEW_CHOICE: PeriodChoice = { preset: "view" }

/** The sidebar's visible calendars; every calendar when none is. */
function defaultCalendars(calendars: Calendar[]): Calendar[] {
  const visible = calendars.filter((calendar) => !calendar.hidden)
  return visible.length > 0 ? visible : calendars
}

function calendarsSummary(chosen: Calendar[], total: number): string {
  if (chosen.length === total) return "Todos"
  if (chosen.length <= 2) return chosen.map((item) => item.name).join(" e ")
  return `${chosen.length} de ${total}`
}

function exportLabel({
  count,
  format,
  error,
  emptyAllowed,
}: {
  count: number | null
  format: string
  error: boolean
  emptyAllowed: boolean
}): string {
  if (error) return "Tentar de novo"
  if (count === null) return `Exportar em ${format}`
  if (count === 0) {
    return emptyAllowed
      ? `Exportar agenda vazia em ${format}`
      : `Exportar em ${format}`
  }
  const total = count.toLocaleString("pt-BR")
  return `Exportar ${total} ${count === 1 ? "evento" : "eventos"} em ${format}`
}

/**
 * The export panel, mounted once in the calendar page. Everything the user
 * picks lives here: the remembered choices (format, data, grouping…) come from
 * localStorage; the period, the calendars and the open page start over from
 * what the calendar shows every time it opens.
 */
export function ExportPanel({ nav }: { nav: CalendarNav }) {
  const { open, setOpen } = useExportPanel()
  const [preferences, patch] = useExportPreferences()
  const calendarsQuery = useCalendars()
  const space = useCurrentSpace()
  const today = useToday()

  const [page, setPage] = useState<string | null>(null)
  const [choice, setChoice] = useState<PeriodChoice>(VIEW_CHOICE)
  // null until touched: follows the sidebar's visible calendars.
  const [chosenIds, setChosenIds] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const controllerRef = useRef<AbortController | null>(null)

  // Every opening starts from what the calendar shows now.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setChoice(VIEW_CHOICE)
      setChosenIds(null)
      setPage(null)
    }
  }

  const { view, anchor, compact } = nav
  const context = useMemo<PeriodContext>(
    () => ({ today, view, anchor, compact }),
    [today, view, anchor, compact]
  )
  const period = useMemo(
    () => resolvePeriod(choice.preset, context, choice.custom),
    [choice, context]
  )
  const check = checkPeriod(period.from, period.to)

  const calendars = calendarsQuery.data ?? NO_CALENDARS
  const chosen = useMemo(() => {
    const picked = chosenIds
      ? calendars.filter((calendar) => chosenIds.includes(calendar.id))
      : []
    return picked.length > 0 ? picked : defaultCalendars(calendars)
  }, [calendars, chosenIds])
  const calendarIds = useMemo(() => chosen.map((item) => item.id), [chosen])
  const chosenSet = useMemo(() => new Set(calendarIds), [calendarIds])

  const data = useExportData({ open, period, calendarIds })

  // Warm the renderer while the person is still choosing.
  const { format } = preferences
  useEffect(() => {
    if (open) preloadExportRenderer(format)
  }, [open, format])

  // Leaving (or unmounting) mid-generation stops it.
  useEffect(() => {
    if (!open) controllerRef.current?.abort()
  }, [open])
  useEffect(() => () => controllerRef.current?.abort(), [])

  function pickPreset(preset: ExportPeriodPreset) {
    setChoice(
      preset === "custom"
        ? { preset, custom: { from: period.from, to: period.to } }
        : { preset }
    )
  }

  function toggleCalendar(id: string) {
    const next = chosenSet.has(id)
      ? calendarIds.filter((item) => item !== id)
      : calendars
          .filter((item) => item.id === id || chosenSet.has(item.id))
          .map((item) => item.id)
    if (next.length > 0) setChosenIds(next)
  }

  async function handleExport() {
    if (busyRef.current) return
    if (data.error) {
      data.refetch()
      return
    }
    if (!data.ready || check !== "ok" || calendarIds.length === 0) return

    busyRef.current = true
    setBusy(true)
    const controller = new AbortController()
    controllerRef.current = controller
    const { signal } = controller

    try {
      const spaceName = space.data?.space.name ?? "Agenda"
      const options: ExportOptions = { ...preferences, period, calendarIds }
      const doc = buildExportDocument({
        events: data.events,
        calendars,
        options,
        spaceName,
        now: new Date(),
      })
      const blob = await generateExportFile(doc, { signal })
      if (signal.aborted) return

      saveFile(blob, exportFileName({ spaceName, period, format }))
      toast.success("Agenda exportada")
      setOpen(false)
    } catch {
      if (!signal.aborted) {
        toast.error("Não foi possível gerar o arquivo. Tente de novo.")
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      busyRef.current = false
      setBusy(false)
    }
  }

  const { grouping, includeEmptyDays } = preferences
  const emptyAllowed = grouping === "day" && includeEmptyDays
  const count = data.count
  const empty = count === 0

  const periodValue =
    check === "invalid" ? (
      "Data inválida"
    ) : check !== "ok" ? (
      "Revise as datas"
    ) : period.preset === "custom" ? (
      describePeriod(period)
    ) : (
      <>
        {EXPORT_PERIOD_PRESET_COPY[period.preset]}
        <span className="text-muted-foreground/60">
          {" · "}
          {describePeriodShort(period, today)}
        </span>
      </>
    )

  const note =
    check !== "ok"
      ? "Revise o período para exportar."
      : data.error
        ? "Não foi possível carregar os eventos. Tente de novo."
        : data.truncated
          ? "Esse período tem eventos demais para um arquivo só. Escolha um período menor para não perder nenhum."
          : empty && !emptyAllowed
            ? "Nenhum evento nesse período."
            : undefined

  const disabled =
    check !== "ok" ||
    calendarIds.length === 0 ||
    (!data.error && (!data.ready || (empty && !emptyAllowed)))

  const pages: Record<string, ExportSheetPage> = {
    period: {
      title: "Período",
      content: (
        <PeriodPage
          period={period}
          context={context}
          onPreset={pickPreset}
          onDays={(custom) => setChoice({ preset: "custom", custom })}
        />
      ),
    },
    calendars: {
      title: "Calendários",
      content: (
        <CalendarsPage
          calendars={calendars}
          chosen={chosenSet}
          onToggle={toggleCalendar}
          onAll={() => setChosenIds(calendars.map((item) => item.id))}
          onVisible={() => setChosenIds(null)}
        />
      ),
    },
    fields: {
      title: "Dados",
      content: (
        <FieldsPage
          fields={preferences.fields}
          onChange={(fields) => patch({ fields })}
        />
      ),
    },
    grouping: {
      title: "Agrupar",
      content: (
        <GroupingPage
          value={grouping}
          onChange={(value) => patch({ grouping: value })}
        />
      ),
    },
    multiDay: {
      title: "Eventos de vários dias",
      content: (
        <MultiDayPage
          value={preferences.multiDay}
          onChange={(value) => patch({ multiDay: value })}
        />
      ),
    },
    layout: {
      title: "Layout",
      content: (
        <LayoutPage
          value={preferences.layout}
          onChange={(value) => patch({ layout: value })}
        />
      ),
    },
    orientation: {
      title: "Orientação",
      content: (
        <OrientationPage
          value={preferences.orientation}
          onChange={(value) => patch({ orientation: value })}
        />
      ),
    },
  }

  return (
    <ExportSheet
      open={open}
      onOpenChange={setOpen}
      onClosed={() => setPage(null)}
      title="Exportar agenda"
      description="Escolha o período, o que entra e o formato do arquivo."
      page={page}
      onPageChange={setPage}
      pages={pages}
      footer={
        <ExportFooter
          label={exportLabel({
            count,
            format: EXPORT_FORMAT_COPY[format].label,
            error: data.error,
            emptyAllowed,
          })}
          busy={busy}
          disabled={disabled}
          onClick={() => void handleExport()}
          note={note}
        />
      }
    >
      <div className="mx-4 flex flex-col gap-2">
        <div {...SWIPE_IGNORE}>
          <SegmentedControl
            value={format}
            options={FORMAT_OPTIONS}
            onChange={(next) => patch({ format: next })}
            aria-label="Formato"
            className="h-11 w-full"
          />
        </div>
        <p className="mx-1 text-xs text-pretty text-muted-foreground">
          {EXPORT_FORMAT_COPY[format].hint}
        </p>
      </div>

      <SettingsGroup>
        <SettingsRow
          label="Período"
          value={periodValue}
          onClick={() => setPage("period")}
        />
      </SettingsGroup>

      <SettingsGroup label="Conteúdo">
        <SettingsRow
          label="Calendários"
          value={calendarsSummary(chosen, calendars.length)}
          onClick={() => setPage("calendars")}
        />
        <SettingsRow
          label="Dados"
          value={`${preferences.fields.length} de ${EXPORT_FIELDS.length}`}
          onClick={() => setPage("fields")}
        />
        <SettingsRow
          label="Agrupar"
          value={EXPORT_GROUPING_COPY[grouping].label}
          onClick={() => setPage("grouping")}
        />
        {grouping === "day" ? (
          <SettingsSwitchRow
            label="Mostrar dias sem eventos"
            checked={includeEmptyDays}
            onCheckedChange={(next) => patch({ includeEmptyDays: next })}
          />
        ) : null}
        <SettingsRow
          label="Eventos de vários dias"
          value={EXPORT_MULTI_DAY_COPY[preferences.multiDay].label}
          onClick={() => setPage("multiDay")}
        />
      </SettingsGroup>

      {format !== "xlsx" ? (
        <SettingsGroup label="Arquivo">
          <SettingsRow
            label="Layout"
            value={EXPORT_LAYOUT_COPY[preferences.layout].label}
            onClick={() => setPage("layout")}
          />
          <SettingsRow
            label="Orientação"
            value={EXPORT_ORIENTATION_COPY[preferences.orientation].label}
            onClick={() => setPage("orientation")}
          />
        </SettingsGroup>
      ) : null}
    </ExportSheet>
  )
}
