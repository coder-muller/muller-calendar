/*
 * "Leve a agenda para onde precisar": the export options on the left, the
 * file they make on the right. Every choice redraws the preview at once.
 *
 * Timeline of a change (one click, one beat):
 *
 *     0  segment pill ........ slides under the new option, 200ms
 *     0  file extension ...... rolls: old one up and out, new one up and in,
 *                              160ms (the name never moves)
 *     0  preview ............. cross-fades with a 2px blur and scale .99,
 *                              180ms; the old page leaves the layout at once
 *                              (popLayout), so nothing stacks or jumps
 *
 * No autoplay: nothing here needs explaining before someone touches it.
 */
import {
  IconCheck,
  IconFileTypePdf,
  IconFileTypeXls,
  IconFileTypeDoc,
} from "@tabler/icons-react"
import { AnimatePresence, m } from "motion/react"
import { useState, type ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { formatMinutes } from "@/lib/calendar/dates"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import {
  CALENDARS,
  WEEK,
  calendarById,
  type CalendarId,
  type SampleEvent,
} from "./sample-week"
import { DEMO_CARD, Section } from "./section"
import { useStory } from "./story"

type Format = "pdf" | "xlsx" | "docx"
type Layout = "agenda" | "table"

const FORMATS: readonly { id: Format; label: string }[] = [
  { id: "pdf", label: "PDF" },
  { id: "xlsx", label: "Excel" },
  { id: "docx", label: "Word" },
]

const LAYOUTS: readonly { id: Layout; label: string }[] = [
  { id: "agenda", label: "Agenda" },
  { id: "table", label: "Tabela" },
]

const DAY_NAMES = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta"]

function Segmented<T extends string>({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string
  options: readonly { id: T; label: string }[]
  value: T
  disabled?: boolean
  onChange: (value: T) => void
}) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.id === value)
  )
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a segmented control; its radios take focus
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={cn(
        "relative grid h-9 rounded-[10px] bg-muted p-0.5 transition-opacity duration-200 pointer-coarse:h-11",
        disabled && "opacity-50"
      )}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      <span
        aria-hidden
        className="absolute inset-y-0.5 left-0.5 rounded-[8px] bg-card shadow-[0_0_0_1px_oklch(0_0_0/0.06),0_1px_2px_oklch(0_0_0/0.08)] transition-transform duration-200 ease-[var(--ease-out-strong)] motion-reduce:transition-none dark:bg-foreground/12 dark:shadow-none"
        style={{
          width: `calc((100% - 4px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map((option) => {
        const checked = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a segment of a segmented control
            role="radio"
            aria-checked={checked}
            disabled={disabled}
            onClick={() => onChange(option.id)}
            className={cn(
              "relative rounded-[8px] text-[13px] font-medium transition-[color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring enabled:active:scale-[0.96]",
              checked ? "text-foreground" : "text-muted-foreground"
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/** The extension rolls; the file name stays where it is. */
function FileName({ format, reduce }: { format: Format; reduce: boolean }) {
  const Icon =
    format === "pdf"
      ? IconFileTypePdf
      : format === "xlsx"
        ? IconFileTypeXls
        : IconFileTypeDoc
  return (
    <p className="flex h-8 items-center gap-2 text-[13px]">
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 items-baseline">
        <span className="truncate">agenda-7-a-11-dez</span>
        <span className="relative inline-grid overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            <m.span
              key={format}
              initial={{ y: reduce ? 0 : "100%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: reduce ? 0 : "-100%", opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT_STRONG }}
              className="col-start-1 row-start-1 text-muted-foreground"
            >
              .{format}
            </m.span>
          </AnimatePresence>
        </span>
      </span>
    </p>
  )
}

function Dot({ calendar }: { calendar: CalendarId }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-1.5 shrink-0 rounded-full",
        calendarColorStyle(calendarById(calendar).color).dot
      )}
    />
  )
}

function AgendaPage({
  events,
  storyId,
  showCalendar,
}: {
  events: readonly SampleEvent[]
  storyId?: string
  showCalendar: boolean
}) {
  return (
    <div className="flex flex-col gap-3.5">
      {WEEK.days.map((day, index) => {
        const today = events.filter((event) => event.day === index)
        if (today.length === 0) return null
        return (
          <div key={day.date} className="flex flex-col gap-1">
            <p className="border-b border-black/10 pb-1 text-[10px] font-semibold text-black/80">
              {DAY_NAMES[index]}, {day.date} de dezembro
            </p>
            {today.map((event) => (
              <p
                key={event.id}
                className={cn(
                  "flex items-baseline gap-2.5 rounded-[3px] py-0.5 text-[10px] leading-snug",
                  event.id === storyId && "-mx-1 bg-black/[0.04] px-1"
                )}
              >
                <span className="w-7 shrink-0 font-mono text-black/50 tabular-nums">
                  {formatMinutes(event.start)}
                </span>
                <span className="min-w-0 flex-1 text-black/85">
                  {event.title}
                </span>
                {showCalendar ? (
                  <span className="flex shrink-0 items-center gap-1 text-black/45 max-[420px]:hidden">
                    <Dot calendar={event.calendar} />
                    {calendarById(event.calendar).name}
                  </span>
                ) : null}
              </p>
            ))}
          </div>
        )
      })}
    </div>
  )
}

function TablePage({
  events,
  storyId,
  showCalendar,
}: {
  events: readonly SampleEvent[]
  storyId?: string
  showCalendar: boolean
}) {
  return (
    <table className="w-full table-fixed border-collapse text-left text-[9.5px] leading-snug">
      <thead>
        <tr className="border-b border-black/15 text-black/50">
          <th className="w-[22%] py-1 font-medium">Data</th>
          <th className="w-[13%] py-1 font-medium">Início</th>
          <th className="py-1 font-medium">Título</th>
          {showCalendar ? (
            <th className="w-[22%] py-1 font-medium max-[420px]:hidden">
              Calendário
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {events.map((event) => (
          <tr
            key={event.id}
            className={cn(
              "border-b border-black/[0.06] text-black/80",
              event.id === storyId && "bg-black/[0.04]"
            )}
          >
            <td className="py-1 pr-1">
              {WEEK.days[event.day]?.short}, {WEEK.days[event.day]?.date}/12
            </td>
            <td className="py-1 font-mono tabular-nums">
              {formatMinutes(event.start)}
            </td>
            <td className="truncate py-1 pr-1">{event.title}</td>
            {showCalendar ? (
              <td className="py-1 max-[420px]:hidden">
                <span className="flex items-center gap-1">
                  <Dot calendar={event.calendar} />
                  <span className="truncate">
                    {calendarById(event.calendar).name}
                  </span>
                </span>
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const COLUMNS = ["A", "B", "C", "D"]

function Sheet({ events }: { events: readonly SampleEvent[] }) {
  const rows: { id: string; cells: ReactNode[] }[] = [
    { id: "header", cells: ["Data", "Início", "Título", "Calendário"] },
    ...events.map((event) => ({
      id: event.id,
      cells: [
        `${String(WEEK.days[event.day]?.date ?? "").padStart(2, "0")}/12/2026`,
        formatMinutes(event.start),
        event.title,
        calendarById(event.calendar).name,
      ],
    })),
  ]
  return (
    <div className="flex h-full flex-col bg-white text-[10px] text-black/80">
      <div className="grid grid-cols-[24px_19%_12%_minmax(0,1fr)_20%] border-b border-black/10 bg-black/[0.03] text-center text-black/45">
        <span />
        {COLUMNS.map((column) => (
          <span key={column} className="border-l border-black/10 py-0.5">
            {column}
          </span>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {rows.map((row, index) => (
          <div
            key={row.id}
            className={cn(
              "grid grid-cols-[24px_19%_12%_minmax(0,1fr)_20%] border-b border-black/[0.07]",
              index === 0 && "font-semibold"
            )}
          >
            <span className="bg-black/[0.03] py-[3px] text-center text-black/40 tabular-nums">
              {index + 1}
            </span>
            {row.cells.map((cell, column) => (
              <span
                key={COLUMNS[column]}
                className={cn(
                  "truncate border-l border-black/[0.07] px-1 py-[3px]",
                  column === 1 && index > 0 && "font-mono tabular-nums"
                )}
              >
                {cell}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="flex border-t border-black/10 bg-black/[0.03] px-2 py-1 text-black/60">
        <span className="rounded-sm bg-white px-2 py-0.5 shadow-[0_0_0_1px_rgb(0_0_0/0.08)]">
          Semana
        </span>
      </div>
    </div>
  )
}

export function ExportDemo({ reduce }: { reduce: boolean }) {
  const { events, story } = useStory()
  const [format, setFormat] = useState<Format>("pdf")
  const [layout, setLayout] = useState<Layout>("agenda")
  const [included, setIncluded] = useState<ReadonlySet<CalendarId>>(
    () => new Set(CALENDARS.map((calendar) => calendar.id))
  )

  const shown = events
    .filter((event) => included.has(event.calendar))
    .toSorted((a, b) => a.day - b.day || a.start - b.start)
  const sheet = format === "xlsx"
  // A sole calendar goes without saying, like the real export.
  const showCalendar = included.size > 1
  const key = `${format}-${sheet ? "table" : layout}-${[...included].join()}`

  const toggle = (id: CalendarId) =>
    setIncluded((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        if (next.size > 1) next.delete(id)
      } else next.add(id)
      return next
    })

  return (
    <Section
      id="exportar"
      title="Leve a agenda para onde precisar."
      body="A semana em PDF, Excel ou Word, como agenda ou tabela, só com os calendários que importam. O arquivo é gerado no seu navegador."
    >
      <div
        className={cn(
          DEMO_CARD,
          "grid overflow-hidden md:grid-cols-[280px_minmax(0,1fr)]"
        )}
      >
        <div className="flex flex-col gap-5 border-b border-border p-4 sm:p-5 md:border-r md:border-b-0">
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">Formato</p>
            <Segmented
              label="Formato"
              options={FORMATS}
              value={format}
              onChange={setFormat}
            />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">Modelo</p>
            <Segmented
              label="Modelo"
              options={LAYOUTS}
              value={sheet ? "table" : layout}
              disabled={sheet}
              onChange={setLayout}
            />
            <p
              className={cn(
                "text-xs text-muted-foreground transition-opacity duration-200",
                sheet ? "opacity-100" : "opacity-0"
              )}
              aria-hidden={!sheet}
            >
              Planilhas saem sempre em tabela.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <p className="pb-1 text-xs text-muted-foreground">Calendários</p>
            {CALENDARS.map((calendar) => {
              const checked = included.has(calendar.id)
              const style = calendarColorStyle(calendar.color)
              return (
                <button
                  key={calendar.id}
                  type="button"
                  // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a calendar row styled like the sidebar's
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggle(calendar.id)}
                  className="-mx-2 flex h-8 items-center gap-2.5 rounded-md px-2 text-left text-[13px] transition-[background-color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] pointer-coarse:h-11 [@media(hover:hover)]:hover:bg-muted/70"
                >
                  <span
                    className={cn(
                      "grid size-4 shrink-0 place-items-center rounded-[5px] border transition-[background-color,border-color] duration-150",
                      checked
                        ? cn(
                            style.dot,
                            "border-transparent text-[oklch(0.205_0_0)]"
                          )
                        : "border-input bg-card"
                    )}
                  >
                    <IconCheck
                      aria-hidden
                      stroke={3}
                      className={cn(
                        "size-3 transition-[opacity,scale] duration-150 ease-[var(--ease-out-strong)]",
                        checked ? "scale-100 opacity-100" : "scale-50 opacity-0"
                      )}
                    />
                  </span>
                  {calendar.name}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3 bg-muted/40 p-4 sm:p-6">
          <FileName format={format} reduce={reduce} />
          <div className="relative grid min-h-0">
            <AnimatePresence initial={false} mode="popLayout">
              <m.div
                key={key}
                initial={{
                  opacity: 0,
                  scale: reduce ? 1 : 0.99,
                  filter: reduce ? "none" : "blur(2px)",
                }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{
                  opacity: 0,
                  scale: reduce ? 1 : 0.99,
                  filter: reduce ? "none" : "blur(2px)",
                }}
                transition={{ duration: 0.18, ease: EASE_OUT_STRONG }}
                aria-hidden
                className="col-start-1 row-start-1 mx-auto h-[420px] w-full max-w-[460px] overflow-hidden rounded-[4px] bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_4px_rgb(0_0_0/0.04),0_12px_32px_-12px_rgb(0_0_0/0.2)] select-none sm:h-[460px]"
              >
                {sheet ? (
                  <Sheet events={shown} />
                ) : (
                  <div className="h-full [mask-image:linear-gradient(to_bottom,#000_85%,transparent)] px-6 pt-6 sm:px-8 sm:pt-8">
                    {format === "docx" ? (
                      <div className="-mx-2 mb-4 flex justify-between border-b border-black/10 pb-1 sm:-mx-4">
                        {Array.from({ length: 17 }, (_, tick) => (
                          <span
                            key={tick}
                            className={cn(
                              "w-px bg-black/20",
                              tick % 4 === 0 ? "h-1.5" : "h-1"
                            )}
                          />
                        ))}
                      </div>
                    ) : null}
                    <p className="text-[15px] font-semibold tracking-[-0.01em] text-black">
                      Almeida &amp; Costa Advogados
                    </p>
                    <p className="mt-0.5 mb-5 text-[10px] text-black/50">
                      7 a 11 de dezembro de 2026
                    </p>
                    {layout === "agenda" ? (
                      <AgendaPage
                        events={shown}
                        storyId={story?.id}
                        showCalendar={showCalendar}
                      />
                    ) : (
                      <TablePage
                        events={shown}
                        storyId={story?.id}
                        showCalendar={showCalendar}
                      />
                    )}
                  </div>
                )}
              </m.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </Section>
  )
}
