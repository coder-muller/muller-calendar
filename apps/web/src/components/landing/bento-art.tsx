/*
 * The little films inside the bento cells. Each one is decorative (the cell's
 * text carries the meaning), loops only while `playing`, and holds a calm,
 * representative frame when it isn't: off screen, in a hidden tab or under
 * reduced motion.
 *
 * A paused film holds whatever step it is on (step 0 before it is first
 * seen), so scrolling a cell into view never changes what is already on
 * screen. Only reduced motion swaps in a fixed, representative frame.
 *
 * Shared rules: transform and opacity (plus a 2px blur on a few small
 * cross-fades, to bridge the two states), CSS transitions for state swaps
 * (they retarget if a step lands mid-flight), the strong ease-out for things
 * arriving, ease-in-out for things travelling, linear for the one constant
 * drift (the holidays strip).
 */
import {
  IconCheck,
  IconFileTypeDoc,
  IconFileTypePdf,
  IconFileTypeXls,
  IconFingerprint,
  IconLock,
  IconSearch,
} from "@tabler/icons-react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"

import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import {
  ALL_DAY,
  CALENDARS,
  EVENTS,
  WEEK,
  calendarById,
  type CalendarId,
} from "./sample-week"
import { useSteps } from "./use-loop"

const FIRST_MINUTE = WEEK.firstHour * 60
const GRID_MINUTES = (WEEK.lastHour - WEEK.firstHour) * 60
const pct = (minutes: number) => `${(minutes / GRID_MINUTES) * 100}%`

/* ------------------------------------------------------------------ */
/* Acesso por membro                                                   */
/* ------------------------------------------------------------------ */

type Level = "edit" | "view" | "hidden"

const MEMBERS: readonly {
  initials: string
  name: string
  preset: string
  access: Partial<Record<CalendarId, Level>>
}[] = [
  { initials: "AA", name: "Ana", preset: "Acesso total", access: {} },
  {
    initials: "BC",
    name: "Bruno",
    preset: "Básico",
    access: { audiencias: "view", prazos: "view" },
  },
  {
    initials: "CM",
    name: "Carla",
    preset: "Personalizado",
    access: { audiencias: "hidden", clientes: "hidden", geral: "view" },
  },
]

const MEMBER_STEPS = [2400, 2400, 2400] as const

/**
 * A member is picked (the pill slides to them) and the week redraws as they
 * see it: hidden calendars' events shrink away, read-only ones get a lock.
 * All of it answers the same pick, so it all starts together (220ms).
 */
export function AccessArt({ playing }: { playing: boolean }) {
  const step = useSteps(playing, MEMBER_STEPS)
  const member = MEMBERS[step] ?? MEMBERS[0]

  return (
    <div className="flex h-full gap-4 p-5 sm:gap-6 sm:p-6">
      <div className="relative flex w-[132px] shrink-0 flex-col gap-1 max-sm:hidden">
        <span
          className="absolute inset-x-0 top-0 h-12 rounded-[10px] bg-muted transition-transform duration-[220ms] ease-[var(--ease-out-strong)]"
          style={{ transform: `translateY(calc(${step} * (100% + 0.25rem)))` }}
        />
        {MEMBERS.map((option, index) => (
          <div
            key={option.initials}
            className="relative flex h-12 items-center gap-2.5 px-2.5"
          >
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-semibold transition-[background-color,color] duration-200",
                index === step
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {option.initials}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] leading-4 font-medium">
                {option.name}
              </span>
              <span className="truncate text-[11px] leading-4 text-muted-foreground">
                {option.preset}
              </span>
            </span>
          </div>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="mb-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          A agenda de
          <span className="grid font-medium text-foreground">
            {MEMBERS.map((option, index) => (
              <span
                key={option.initials}
                className={cn(
                  "col-start-1 row-start-1 transition-opacity duration-200",
                  index === step ? "opacity-100" : "opacity-0"
                )}
              >
                {option.name}
              </span>
            ))}
          </span>
        </p>
        <div className="relative grid min-h-0 flex-1 grid-cols-5 gap-1">
          {WEEK.days.map((day, dayIndex) => (
            <div key={day.date} className="relative rounded-[6px] bg-muted/50">
              {EVENTS.filter((event) => event.day === dayIndex).map((event) => {
                const level = member.access[event.calendar] ?? "edit"
                const color = calendarColorStyle(
                  calendarById(event.calendar).color
                )
                return (
                  <span
                    key={event.id}
                    style={{
                      top: pct(event.start - FIRST_MINUTE),
                      height: `calc(${pct(event.minutes)} - 3px)`,
                    }}
                    className={cn(
                      "absolute inset-x-[3px] overflow-hidden rounded-[4px] border-l-2 bg-card transition-[opacity,scale] duration-[220ms] ease-[var(--ease-out-strong)]",
                      color.accent,
                      level === "hidden" && "scale-90 opacity-0"
                    )}
                  >
                    <span className={cn("absolute inset-0", color.soft)} />
                    <IconLock
                      className={cn(
                        "absolute top-1 right-1 size-2.5 text-muted-foreground transition-opacity duration-200",
                        level === "view" ? "opacity-100" : "opacity-0"
                      )}
                    />
                  </span>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Busca                                                               */
/* ------------------------------------------------------------------ */

const QUERIES = ["audi", "prazo", "lumen"] as const
const TYPE_MS = 120
const HOLD_MS = 1900
const CLEAR_MS = 350

/** One step per typed letter, then a hold, then the field clears. */
const SEARCH_STEPS = QUERIES.flatMap((query) => [
  ...Array.from({ length: query.length }, () => TYPE_MS),
  HOLD_MS,
  CLEAR_MS,
])

function searchFrame(step: number) {
  let cursor = 0
  for (const query of QUERIES) {
    const length = query.length + 2
    if (step < cursor + length) {
      const local = step - cursor
      return local <= query.length ? query.slice(0, local + 1) : ""
    }
    cursor += length
  }
  return ""
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()

const SEARCHABLE: readonly {
  id: string
  title: string
  day: number
  calendar: CalendarId
}[] = [...EVENTS, ...ALL_DAY]

/**
 * The palette types three searches on its own. Results swap as plain fades
 * (120ms, no stagger: a palette is a high-frequency surface in the app, and
 * the drawing should feel like it).
 */
export function SearchArt({ playing }: { playing: boolean }) {
  const step = useSteps(playing, SEARCH_STEPS)
  const still = useReducedMotion() ?? false
  const query = still ? "audi" : searchFrame(step)
  const needle = fold(query)
  const hits = needle
    ? SEARCHABLE.filter((item) => fold(item.title).includes(needle)).slice(0, 3)
    : []

  return (
    <div className="flex h-full items-start justify-center px-5 pt-6 sm:pt-8">
      <div className="w-full max-w-[300px] overflow-hidden rounded-[12px] bg-popover shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_12px_32px_-12px_oklch(0_0_0/0.2)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.09),0_12px_32px_-12px_oklch(0_0_0/0.6)]">
        <div className="flex h-11 items-center gap-2.5 border-b border-border/70 px-3.5">
          <IconSearch
            className="size-4 shrink-0 text-muted-foreground/70"
            stroke={1.75}
          />
          <span className="flex min-w-0 flex-1 items-center text-sm">
            {query ? (
              <span>{query}</span>
            ) : (
              <span className="text-muted-foreground/60">
                Pesquisar eventos
              </span>
            )}
            <span
              className="ml-px h-4 w-px animate-caret bg-foreground motion-reduce:animate-none"
              style={{ animationPlayState: playing ? "running" : "paused" }}
            />
          </span>
          <kbd className="rounded-[5px] bg-muted px-1.5 text-[11px] text-muted-foreground">
            ⌘K
          </kbd>
        </div>
        <div className="flex h-[120px] flex-col gap-px p-1.5">
          <AnimatePresence initial={false} mode="popLayout">
            {hits.map((hit, index) => {
              const at = fold(hit.title).indexOf(needle)
              return (
                <m.div
                  key={hit.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12 }}
                  className={cn(
                    "flex h-9 items-center gap-2.5 rounded-[7px] px-2.5 text-[13px]",
                    index === 0 && "bg-muted"
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      calendarColorStyle(calendarById(hit.calendar).color).dot
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate text-foreground/80">
                    {hit.title.slice(0, at)}
                    <b className="font-semibold text-foreground">
                      {hit.title.slice(at, at + needle.length)}
                    </b>
                    {hit.title.slice(at + needle.length)}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                    {WEEK.days[hit.day]?.short} {WEEK.days[hit.day]?.date}
                  </span>
                </m.div>
              )
            })}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Histórico                                                           */
/* ------------------------------------------------------------------ */

const ENTRIES = [
  {
    initials: "AA",
    who: "Ana",
    did: "adicionou um link",
    before: "Sem link",
    after: "Meet",
  },
  {
    initials: "ML",
    who: "Marina",
    did: "moveu o evento",
    before: "Geral",
    after: "Audiências",
  },
  {
    initials: "RS",
    who: "Rafael",
    did: "mudou o horário",
    before: "16:00",
    after: "14:00",
  },
  { initials: "CM", who: "Carla", did: "criou o evento" },
] as const

/** Four reveals (oldest first), a rest with everything shown, a fade out. */
const HISTORY_STEPS = [650, 650, 650, 650, 2600, 500] as const

/**
 * The rail fills from the bottom up, the way the history grows: each entry
 * rises 6px into place as the one before it settles (overlapping, 650ms
 * apart). At the end they leave together, never one by one.
 */
export function HistoryArt({ playing }: { playing: boolean }) {
  const step = useSteps(playing, HISTORY_STEPS)
  const still = useReducedMotion() ?? false
  // How many of the newest-first rows are out; all of them when still.
  const shown = still ? ENTRIES.length : step >= 5 ? 0 : Math.min(step + 1, 4)

  return (
    <div className="flex h-full flex-col justify-center px-5 sm:px-6">
      <ol className="relative flex flex-col">
        <span className="absolute top-3 bottom-3 left-[13px] w-px bg-border" />
        {ENTRIES.map((entry, index) => {
          // Rows are newest first; the oldest (last) appears first.
          const visible = ENTRIES.length - index <= shown
          return (
            <li
              key={entry.initials}
              className={cn(
                "relative flex gap-3 py-1.5 transition-[opacity,translate] duration-300 ease-[var(--ease-out-strong)]",
                visible
                  ? "translate-y-0 opacity-100"
                  : "translate-y-1.5 opacity-0"
              )}
            >
              <span
                className={cn(
                  "relative grid size-[27px] shrink-0 place-items-center rounded-full text-[9px] font-semibold ring-4 ring-card",
                  index === 0
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground"
                )}
              >
                {entry.initials}
              </span>
              <span className="flex min-w-0 flex-col pt-0.5">
                <span className="truncate text-[12.5px] leading-5 text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {entry.who}
                  </span>{" "}
                  {entry.did}
                </span>
                {"before" in entry ? (
                  <span className="flex items-center gap-1 text-[11.5px] leading-4">
                    <del className="text-muted-foreground decoration-muted-foreground/40">
                      {entry.before}
                    </del>
                    <span className="text-muted-foreground">→</span>
                    <ins className="text-foreground no-underline">
                      {entry.after}
                    </ins>
                  </span>
                ) : null}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Exportar                                                            */
/* ------------------------------------------------------------------ */

const FORMATS = [
  { ext: "pdf", Icon: IconFileTypePdf },
  { ext: "xlsx", Icon: IconFileTypeXls },
  { ext: "docx", Icon: IconFileTypeDoc },
] as const

const EXPORT_STEPS = [2400, 2400, 2400] as const

/**
 * One sheet of paper, three files. Every 2.4s the extension rolls (old one up
 * and out, new one up and in, 180ms) and the page under it cross-fades with
 * a 2px blur, so the swap reads as the same document, re-saved.
 */
export function ExportArt({ playing }: { playing: boolean }) {
  const step = useSteps(playing, EXPORT_STEPS)
  const format = FORMATS[step] ?? FORMATS[0]
  const rows = EVENTS.slice(0, 6)

  return (
    <div className="flex h-full flex-col items-center justify-end gap-3 px-5 pt-5">
      <p className="flex h-6 items-center gap-1.5 rounded-full bg-card px-2.5 text-[11.5px] shadow-[0_0_0_1px_oklch(0_0_0/0.07)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.1)]">
        <format.Icon className="size-3.5 text-muted-foreground" />
        agenda-semana
        <span className="relative inline-grid overflow-hidden text-muted-foreground">
          <AnimatePresence initial={false} mode="popLayout">
            <m.span
              key={format.ext}
              initial={{ y: "100%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "-100%", opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT_STRONG }}
              className="col-start-1 row-start-1"
            >
              .{format.ext}
            </m.span>
          </AnimatePresence>
        </span>
      </p>
      <div className="relative grid h-[150px] w-[180px] sm:h-[164px]">
        <AnimatePresence initial={false} mode="popLayout">
          <m.div
            key={format.ext}
            initial={{ opacity: 0, filter: "blur(2px)" }}
            animate={{ opacity: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, filter: "blur(2px)" }}
            transition={{ duration: 0.2, ease: EASE_OUT_STRONG }}
            className="col-start-1 row-start-1 overflow-hidden rounded-t-[4px] bg-white px-3 pt-3 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_8px_24px_-8px_rgb(0_0_0/0.25)]"
          >
            {format.ext === "xlsx" ? (
              <div className="-mx-3 -mt-3 grid grid-cols-[14px_1fr_1fr_2fr] text-[6.5px] text-black/45">
                {["", "A", "B", "C"].map((letter) => (
                  <span
                    key={letter}
                    className="border-r border-b border-black/10 bg-black/[0.03] py-0.5 text-center"
                  >
                    {letter}
                  </span>
                ))}
                {rows.map((event, row) => (
                  <div key={event.id} className="contents">
                    <span className="border-r border-b border-black/[0.07] bg-black/[0.03] py-[3px] text-center">
                      {row + 1}
                    </span>
                    <span className="border-r border-b border-black/[0.07] px-1 py-[3px] text-black/70">
                      {WEEK.days[event.day]?.date}/12
                    </span>
                    <span className="border-r border-b border-black/[0.07] px-1 py-[3px] font-mono text-black/70">
                      {String(Math.floor(event.start / 60)).padStart(2, "0")}:
                      {String(event.start % 60).padStart(2, "0")}
                    </span>
                    <span className="truncate border-b border-black/[0.07] px-1 py-[3px] text-black/70">
                      {event.title}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {format.ext === "docx" ? (
                  <div className="-mx-1 mb-2 flex justify-between border-b border-black/10 pb-0.5">
                    {Array.from({ length: 13 }, (_, tick) => (
                      <span
                        key={tick}
                        className={cn(
                          "w-px bg-black/20",
                          tick % 4 === 0 ? "h-1" : "h-0.5"
                        )}
                      />
                    ))}
                  </div>
                ) : null}
                <p className="text-[8px] font-semibold text-black">
                  Almeida &amp; Costa
                </p>
                <p className="mb-2 text-[6px] text-black/45">
                  7 a 11 de dezembro
                </p>
                <div className="flex flex-col gap-1">
                  {rows.map((event) => (
                    <div
                      key={event.id}
                      className="flex items-center gap-1.5 text-[6.5px]"
                    >
                      <span className="w-5 font-mono text-black/40">
                        {String(Math.floor(event.start / 60)).padStart(2, "0")}:
                        {String(event.start % 60).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-black/75">
                        {event.title}
                      </span>
                      <span
                        className={cn(
                          "size-1 shrink-0 rounded-full",
                          calendarColorStyle(calendarById(event.calendar).color)
                            .dot
                        )}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Feriados                                                            */
/* ------------------------------------------------------------------ */

const HOLIDAYS = [
  { day: 25, month: "dez", name: "Natal" },
  { day: 1, month: "jan", name: "Confraternização Universal" },
  { day: 9, month: "fev", name: "Carnaval" },
  { day: 26, month: "mar", name: "Sexta-feira Santa" },
  { day: 21, month: "abr", name: "Tiradentes" },
  { day: 1, month: "mai", name: "Dia do Trabalho" },
  { day: 27, month: "mai", name: "Corpus Christi" },
  { day: 7, month: "set", name: "Independência do Brasil" },
  { day: 12, month: "out", name: "Nossa Senhora Aparecida" },
  { day: 2, month: "nov", name: "Finados" },
  { day: 15, month: "nov", name: "Proclamação da República" },
  { day: 20, month: "nov", name: "Consciência Negra" },
] as const

function HolidayTile({ holiday }: { holiday: (typeof HOLIDAYS)[number] }) {
  return (
    <span className="flex shrink-0 items-center gap-2.5 rounded-[12px] bg-card py-2 pr-4 pl-2 shadow-[0_0_0_1px_oklch(0_0_0/0.06),0_1px_2px_oklch(0_0_0/0.04)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.08)]">
      <span className="flex size-9 flex-col items-center justify-center rounded-[8px] bg-muted leading-none">
        <span className="text-[9px] text-muted-foreground">
          {holiday.month}
        </span>
        <span className="font-mono text-[13px] font-medium tabular-nums">
          {holiday.day}
        </span>
      </span>
      <span className="text-[13px] whitespace-nowrap">{holiday.name}</span>
    </span>
  )
}

/**
 * Two strips of the year's holidays drifting in opposite directions, the
 * lower one slower. Constant motion, so linear; the content is doubled so
 * the loop has no seam. Paused (not reset) whenever the cell isn't playing.
 */
export function HolidaysArt({ playing }: { playing: boolean }) {
  const rows = [HOLIDAYS.slice(0, 6), HOLIDAYS.slice(6)]
  return (
    <div className="flex h-full flex-col justify-center gap-3 [mask-image:linear-gradient(to_right,transparent,#000_12%,#000_88%,transparent)]">
      {rows.map((row, index) => (
        <div key={row[0]?.name} className="flex w-max">
          <div
            className={cn(
              "flex w-max animate-marquee gap-3 pr-3",
              index === 1 &&
                "[animation-direction:reverse] [animation-duration:60s]"
            )}
            style={{ animationPlayState: playing ? "running" : "paused" }}
          >
            {row.map((holiday) => (
              <HolidayTile key={holiday.name} holiday={holiday} />
            ))}
            {row.map((holiday) => (
              <HolidayTile key={`${holiday.name}-again`} holiday={holiday} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Passkey                                                             */
/* ------------------------------------------------------------------ */

const PASSKEY_STEPS = [900, 1200, 2000, 500] as const

/**
 * Rest, scan (a line sweeps down the fingerprint, 1.1s ease-in-out), done:
 * the print cross-fades into a check (scale .25 → 1, blur 4px → 0, a spring
 * with no bounce) as the caption swaps. Then it all eases back.
 */
export function PasskeyArt({ playing }: { playing: boolean }) {
  const step = useSteps(playing, PASSKEY_STEPS)
  const still = useReducedMotion() ?? false
  const scanning = playing && step === 1
  const done = still || step === 2

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      <div className="relative grid size-20 place-items-center overflow-hidden rounded-[22px] bg-card shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_8px_24px_-10px_oklch(0_0_0/0.2)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.1)]">
        <AnimatePresence initial={false} mode="popLayout">
          {done ? (
            <m.span
              key="check"
              initial={{ scale: 0.25, opacity: 0, filter: "blur(4px)" }}
              animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
              exit={{ scale: 0.25, opacity: 0, filter: "blur(4px)" }}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
              className="col-start-1 row-start-1 grid size-10 place-items-center rounded-full bg-foreground text-background"
            >
              <IconCheck className="size-5" stroke={2.5} />
            </m.span>
          ) : (
            <m.span
              key="print"
              initial={{ scale: 0.25, opacity: 0, filter: "blur(4px)" }}
              animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
              exit={{ scale: 0.25, opacity: 0, filter: "blur(4px)" }}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
              className="col-start-1 row-start-1"
            >
              <IconFingerprint
                className="size-10 text-foreground/80"
                stroke={1.5}
              />
            </m.span>
          )}
        </AnimatePresence>
        <span
          className={cn(
            "absolute inset-x-3 top-0 h-px bg-calendar-now shadow-[0_0_8px_1px_var(--calendar-now)]",
            scanning
              ? "translate-y-[78px] opacity-100 transition-[translate,opacity] duration-[1100ms] ease-[cubic-bezier(0.77,0,0.175,1)]"
              : "translate-y-0 opacity-0 transition-opacity duration-150"
          )}
        />
      </div>
      <p className="grid text-center text-[13px]">
        {(["Entrar com passkey", "Bem-vinda, Ana"] as const).map(
          (label, index) => (
            <span
              key={label}
              className={cn(
                "col-start-1 row-start-1 transition-opacity duration-200",
                (index === 1) === done ? "opacity-100" : "opacity-0",
                index === 0 && "text-muted-foreground"
              )}
            >
              {label}
            </span>
          )
        )}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Recorrência                                                         */
/* ------------------------------------------------------------------ */

const PRESETS = [
  { label: "Toda segunda", on: (_week: number, day: number) => day === 0 },
  { label: "Todos os dias úteis", on: () => true },
  {
    label: "Todo mês no dia 7",
    on: (week: number, day: number) => week === 0 && day === 0,
  },
] as const

const RECURRENCE_STEPS = [2600, 2600, 2600] as const

/**
 * The repeat menu picks a preset (the pill slides, 220ms) and the month
 * under it lights up to match: cells switch on as a wave down the weeks
 * (delay grows 22ms a cell, capped), and switch off all at once.
 */
export function RecurrenceArt({ playing }: { playing: boolean }) {
  const step = useSteps(playing, RECURRENCE_STEPS)
  const preset = PRESETS[step] ?? PRESETS[0]
  const lilac = calendarColorStyle("lilac")

  return (
    <div className="flex h-full items-center gap-5 p-5 sm:gap-8 sm:p-6">
      <div className="relative flex w-[164px] shrink-0 flex-col gap-0.5 rounded-[12px] bg-card p-1 shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_8px_24px_-12px_oklch(0_0_0/0.18)] max-sm:hidden dark:shadow-[0_0_0_1px_oklch(1_0_0/0.1)]">
        <span
          className="absolute inset-x-1 top-1 h-8 rounded-[8px] bg-muted transition-transform duration-[220ms] ease-[var(--ease-out-strong)]"
          style={{ transform: `translateY(calc(${step} * (100% + 0.125rem)))` }}
        />
        {PRESETS.map((option, index) => (
          <span
            key={option.label}
            className="relative flex h-8 items-center justify-between px-2.5 text-[12.5px]"
          >
            {option.label}
            <IconCheck
              className={cn(
                "size-3.5 transition-opacity duration-150",
                index === step ? "opacity-100" : "opacity-0"
              )}
            />
          </span>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Reunião de pauta</span>
          <span className="sm:hidden">{preset.label}</span>
        </p>
        <div className="grid grid-cols-5 gap-1.5">
          {["seg", "ter", "qua", "qui", "sex"].map((day) => (
            <span
              key={day}
              className="text-center text-[10px] text-muted-foreground"
            >
              {day}
            </span>
          ))}
          {Array.from({ length: 4 }, (_row, week) =>
            Array.from({ length: 5 }, (_cell, day) => {
              const lit = preset.on(week, day)
              const index = week * 5 + day
              return (
                <span
                  key={index}
                  className="relative h-7 overflow-hidden rounded-[6px] bg-muted/60"
                >
                  <span
                    className={cn(
                      "absolute inset-0 rounded-[inherit] border-l-2 bg-card transition-[opacity,scale] ease-[var(--ease-out-strong)]",
                      lilac.accent,
                      lit
                        ? "scale-100 opacity-100 duration-300"
                        : "scale-90 opacity-0 duration-150"
                    )}
                    style={{
                      transitionDelay: lit
                        ? `${Math.min(index * 22, 300)}ms`
                        : "0ms",
                    }}
                  >
                    <span className={cn("absolute inset-0", lilac.soft)} />
                  </span>
                </span>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Cores vivas                                                         */
/* ------------------------------------------------------------------ */

const VIVID_STEPS = [2600, 2600] as const
const SWATCHES = [
  ...CALENDARS.map((calendar) => ({
    name: calendar.name,
    color: calendar.color,
  })),
  { name: "Feriados", color: "green" as const },
]

/**
 * The switch flips on its own and every block re-tints at once: a 400ms
 * colour cross-fade, the same moment the thumb slides. Nothing moves; only
 * colour changes, which is the whole point of the setting.
 */
export function VividArt({ playing }: { playing: boolean }) {
  const step = useSteps(playing, VIVID_STEPS)
  const still = useReducedMotion() ?? false
  const vivid = still || step === 1

  return (
    <div
      data-event-palette={vivid ? "vivid" : "soft"}
      className="flex h-full flex-col justify-center gap-4 p-5 sm:p-6"
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium">Cores vivas</span>
        <span className="pointer-events-none">
          <Switch checked={vivid} tabIndex={-1} aria-hidden />
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {SWATCHES.map((swatch) => {
          const style = calendarColorStyle(swatch.color)
          return (
            <span
              key={swatch.name}
              className={cn(
                "relative flex h-9 items-center overflow-hidden rounded-[7px] border-l-[3px] bg-card px-2 text-[11.5px] font-semibold transition-[border-color] duration-[400ms]",
                style.accent
              )}
            >
              <span
                className={cn(
                  "absolute inset-0 transition-[background-color] duration-[400ms]",
                  style.soft
                )}
              />
              <span className="relative truncate">{swatch.name}</span>
            </span>
          )
        })}
      </div>
    </div>
  )
}
