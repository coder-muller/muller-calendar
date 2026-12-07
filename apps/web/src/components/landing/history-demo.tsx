/*
 * "Nada se perde": the history of the event the page follows, rewindable.
 * Drag the slider (or pick an entry, or use the arrows) and the event goes
 * back to how it was: the block slides to its old time, takes its old
 * calendar's colour, and the card says what that version looked like.
 * Entries that hadn't happened yet at that point step back.
 *
 * Timeline of a version change (one gesture, everything starts together):
 *
 *     0  slider thumb ........ glides to the stop, 200ms ease-out
 *     0  event block ......... moves to the old time, 420ms ease-in-out
 *                              (it travels on screen, so in-out, not out)
 *     0  block colour ........ cross-fades, 200ms
 *     0  card fields ......... changed values cross-fade (2px blur), 160ms
 *     0  later entries ....... dim to 45%, 200ms
 *
 * Explanation, once per visit: when half in view and untouched, it rewinds
 * one version at a time (900ms apart) to the first, rests, then jumps back
 * to now in one move.
 */
import { IconLink, IconVideo } from "@tabler/icons-react"
import { AnimatePresence, m } from "motion/react"
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { formatMinutes } from "@/lib/calendar/dates"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import {
  WEEK,
  calendarById,
  describeDay,
  type CalendarId,
  type SampleEvent,
} from "./sample-week"
import { DEMO_CARD, Section } from "./section"
import { useStory } from "./story"
import { useSeenOnce, useTouched } from "./use-demo"

const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const
const FIRST_MINUTE = WEEK.firstHour * 60
const LAST_MINUTE = WEEK.lastHour * 60
/** Pixels per hour in the day column. */
const HOUR_PX = 26
const HOURS = Array.from(
  { length: WEEK.lastHour - WEEK.firstHour + 1 },
  (_, index) => WEEK.firstHour + index
)

type Snapshot = {
  title: string
  day: number
  start: number
  minutes: number
  calendar: CalendarId
  link: boolean
}

type Version = {
  who: string
  initials: string
  did: string
  when: string
  snapshot: Snapshot
  change?: { before: string; after: string }
}

const span = (start: number, minutes: number) =>
  `${formatMinutes(start)} – ${formatMinutes(start + minutes)}`

/**
 * Four versions that end at the event as it is now: created two hours off,
 * in another calendar, without a link; then each of those fixed by someone.
 */
function versionsOf(event: SampleEvent, byVisitor: boolean): Version[] {
  const now: Snapshot = {
    title: event.title,
    day: event.day,
    start: event.start,
    minutes: event.minutes,
    calendar: event.calendar,
    link: true,
  }
  const later = event.start + 120
  const oldStart =
    later + event.minutes <= LAST_MINUTE
      ? later
      : Math.max(FIRST_MINUTE, event.start - 120)
  const oldCalendar: CalendarId =
    event.calendar === "geral" ? "equipe" : "geral"

  const created: Snapshot = {
    ...now,
    start: oldStart,
    calendar: oldCalendar,
    link: false,
  }
  const retimed: Snapshot = { ...created, start: now.start }
  const moved: Snapshot = { ...retimed, calendar: now.calendar }

  return [
    {
      who: byVisitor ? "Você" : "Carla Mendes",
      initials: byVisitor ? "EU" : "CM",
      did: "criou o evento",
      when: "há 6 dias",
      snapshot: created,
    },
    {
      who: "Rafael Souza",
      initials: "RS",
      did: "mudou o horário",
      when: "há 3 dias",
      snapshot: retimed,
      change: {
        before: span(created.start, created.minutes),
        after: span(retimed.start, retimed.minutes),
      },
    },
    {
      who: "Marina Lopes",
      initials: "ML",
      did: "moveu para outro calendário",
      when: "ontem",
      snapshot: moved,
      change: {
        before: calendarById(created.calendar).name,
        after: calendarById(moved.calendar).name,
      },
    },
    {
      who: "Ana Almeida",
      initials: "AA",
      did: "adicionou um link",
      when: "há 2 h",
      snapshot: now,
      change: { before: "Sem link", after: "Google Meet" },
    },
  ]
}

const REWIND_START_MS = 700
const REWIND_STEP_MS = 900
const REST_MS = 1400

/** A value that cross-fades in place when it changes. */
function Swap({
  value,
  reduce,
  className,
  children,
}: {
  value: string
  reduce: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <span className={cn("grid", className)}>
      <AnimatePresence initial={false} mode="popLayout">
        <m.span
          key={value}
          initial={{ opacity: 0, filter: reduce ? "none" : "blur(2px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, filter: reduce ? "none" : "blur(2px)" }}
          transition={{ duration: 0.16, ease: EASE_OUT_STRONG }}
          className="col-start-1 row-start-1 min-w-0"
        >
          {children}
        </m.span>
      </AnimatePresence>
    </span>
  )
}

function Slider({
  value,
  count,
  labels,
  onChange,
}: {
  value: number
  count: number
  labels: readonly string[]
  onChange: (value: number) => void
}) {
  const track = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const pick = (clientX: number) => {
    const box = track.current?.getBoundingClientRect()
    if (!box) return
    const ratio = Math.min(1, Math.max(0, (clientX - box.left) / box.width))
    onChange(Math.round(ratio * (count - 1)))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? -1
          : 0
    if (event.key === "Home") onChange(0)
    else if (event.key === "End") onChange(count - 1)
    else if (step) onChange(Math.min(count - 1, Math.max(0, value + step)))
    else return
    event.preventDefault()
  }

  const percent = (value / (count - 1)) * 100

  return (
    <div
      ref={track}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a slider that snaps to versions and draws its stops; keys handled below
      role="slider"
      tabIndex={0}
      aria-label="Versão do evento"
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={value}
      aria-valuetext={labels[value]}
      onKeyDown={onKeyDown}
      onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
        dragging.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
        pick(event.clientX)
      }}
      onPointerMove={(event) => {
        if (dragging.current) pick(event.clientX)
      }}
      onPointerUp={() => {
        dragging.current = false
      }}
      onPointerCancel={() => {
        dragging.current = false
      }}
      className="group/slider relative h-11 cursor-grab touch-pan-y rounded-md outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
    >
      <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-border" />
      <span
        className="absolute top-1/2 left-0 h-0.5 w-full origin-left -translate-y-1/2 rounded-full bg-foreground transition-transform duration-200 ease-[var(--ease-out-strong)] motion-reduce:transition-none"
        style={{ transform: `scaleX(${percent / 100})` }}
      />
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={cn(
            "absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[background-color] duration-200",
            index <= value ? "bg-foreground" : "bg-border"
          )}
          style={{ left: `${(index / (count - 1)) * 100}%` }}
        />
      ))}
      {/* The thumb rides a full-width layer, so it moves by transform only. */}
      <span
        className="pointer-events-none absolute inset-0 transition-transform duration-200 ease-[var(--ease-out-strong)] motion-reduce:transition-none"
        style={{ transform: `translateX(${percent}%)` }}
      >
        <span className="absolute top-1/2 left-0 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-card shadow-[0_0_0_1px_oklch(0_0_0/0.12),0_2px_6px_oklch(0_0_0/0.16)] transition-[scale] duration-150 ease-[var(--ease-out-strong)] group-active/slider:scale-110 dark:shadow-[0_0_0_1px_oklch(1_0_0/0.2),0_2px_6px_oklch(0_0_0/0.5)]" />
      </span>
    </div>
  )
}

export function HistoryDemo({ reduce }: { reduce: boolean }) {
  const { story, created } = useStory()
  const versions = story ? versionsOf(story, created.includes(story.id)) : []
  const latest = versions.length - 1
  // The choice belongs to one event: a new thread starts at its present.
  const [choice, setChoice] = useState<{ id?: string; index: number }>({
    index: latest,
  })
  const at = choice.id === story?.id ? Math.min(choice.index, latest) : latest
  const storyId = story?.id
  const setSelected = (index: number) => setChoice({ id: storyId, index })
  const card = useRef<HTMLDivElement>(null)
  const seen = useSeenOnce(card)
  const touched = useTouched(card)

  useEffect(() => {
    if (!seen || touched || reduce || latest < 1) return undefined
    const timers: ReturnType<typeof setTimeout>[] = []
    for (let step = 1; step <= latest; step += 1) {
      timers.push(
        setTimeout(
          () => setChoice({ id: storyId, index: latest - step }),
          REWIND_START_MS + (step - 1) * REWIND_STEP_MS
        )
      )
    }
    timers.push(
      setTimeout(
        () => setChoice({ id: storyId, index: latest }),
        REWIND_START_MS + (latest - 1) * REWIND_STEP_MS + REST_MS
      )
    )
    return () => timers.forEach(clearTimeout)
  }, [seen, touched, reduce, latest, storyId])

  const version = versions[at]
  if (!story || !version) {
    // Every event was deleted up in the hero: keep the chapter, point back.
    return (
      <Section
        id="historico"
        title="Nada se perde."
        body="Cada mudança guarda quem fez, quando e o que era antes."
      >
        <div
          className={cn(
            DEMO_CARD,
            "flex min-h-60 flex-col items-center justify-center gap-1 p-8 text-center"
          )}
        >
          <p className="text-sm font-medium">A semana ficou vazia</p>
          <p className="max-w-[24rem] text-[13px] text-pretty text-muted-foreground">
            Crie um evento na agenda lá em cima, ou restaure a semana, para ver
            o histórico dele aqui.
          </p>
        </div>
      </Section>
    )
  }
  const shot = version.snapshot
  const calendar = calendarById(shot.calendar)
  const color = calendarColorStyle(calendar.color)

  return (
    <Section
      id="historico"
      title="Nada se perde."
      body="Cada mudança guarda quem fez, quando e o que era antes. Arraste para ver o evento como ele estava."
    >
      <div
        ref={card}
        className={cn(
          DEMO_CARD,
          "grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]"
        )}
      >
        {/* The event at the chosen version. */}
        <div className="flex min-w-0 flex-col gap-6 border-b border-border bg-muted/40 p-4 sm:p-6 lg:border-r lg:border-b-0">
          <div className="flex min-w-0 gap-4 sm:gap-6">
            {/* One day column: the block slides to the old time. */}
            <div
              aria-hidden
              className="w-[104px] shrink-0 select-none sm:w-[132px]"
            >
              <p className="pb-2 text-center text-[11px] text-muted-foreground">
                {WEEK.days[shot.day]?.short} {WEEK.days[shot.day]?.date}
              </p>
              <div
                className="relative rounded-[10px] border border-border bg-card"
                style={{ height: (HOURS.length - 1) * HOUR_PX }}
              >
                {HOURS.slice(1, -1).map((hour, row) => (
                  <span
                    key={hour}
                    className="absolute inset-x-0 border-t border-border/70"
                    style={{ top: (row + 1) * HOUR_PX }}
                  >
                    {hour % 2 === 0 ? (
                      <span className="absolute left-1.5 -translate-y-1/2 bg-card px-0.5 font-mono text-[9px] leading-none text-muted-foreground tabular-nums">
                        {hour}h
                      </span>
                    ) : null}
                  </span>
                ))}
                <m.div
                  initial={false}
                  animate={{ y: ((shot.start - FIRST_MINUTE) / 60) * HOUR_PX }}
                  transition={{
                    duration: reduce ? 0 : 0.42,
                    ease: EASE_IN_OUT,
                  }}
                  style={{ height: (shot.minutes / 60) * HOUR_PX - 3 }}
                  className={cn(
                    "absolute inset-x-1.5 top-px z-10 overflow-hidden rounded-[6px] border-l-[3px] bg-card px-1.5 py-0.5 transition-[border-color] duration-200",
                    color.accent
                  )}
                >
                  <span
                    className={cn(
                      "absolute inset-0 transition-[background-color] duration-200",
                      color.soft
                    )}
                  />
                  <span className="relative block truncate text-[11px] leading-tight font-semibold">
                    {shot.title}
                  </span>
                  {/* Under 90 minutes the block only fits its title. */}
                  {shot.minutes >= 90 ? (
                    <span className="relative block truncate font-mono text-[10px] leading-tight text-muted-foreground tabular-nums">
                      {formatMinutes(shot.start)}
                    </span>
                  ) : null}
                </m.div>
              </div>
            </div>

            {/* The card as it read then. */}
            <div className="flex min-w-0 flex-1 flex-col gap-3 pt-6">
              <Swap
                value={at === latest ? "now" : version.when}
                reduce={reduce}
                className="text-xs text-muted-foreground"
              >
                {at === latest ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-1.5 rounded-full bg-calendar-now" />
                    Versão atual
                  </span>
                ) : (
                  `Como estava ${version.when}`
                )}
              </Swap>
              <div className="flex flex-col gap-1.5 rounded-[12px] bg-card p-4 shadow-[0_0_0_1px_oklch(0_0_0/0.06),0_4px_12px_-6px_oklch(0_0_0/0.1)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.08)]">
                <Swap
                  value={shot.calendar}
                  reduce={reduce}
                  className="text-xs text-muted-foreground"
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cn("size-2 shrink-0 rounded-full", color.dot)}
                    />
                    {calendar.name}
                  </span>
                </Swap>
                <p className="text-[15px] leading-snug font-medium [overflow-wrap:anywhere]">
                  {shot.title}
                </p>
                <Swap
                  value={`${shot.start}`}
                  reduce={reduce}
                  className="text-[13px] text-muted-foreground"
                >
                  <span>
                    <span>{describeDay(shot.day)}</span>{" "}
                    <span className="font-mono whitespace-nowrap tabular-nums">
                      · {span(shot.start, shot.minutes)}
                    </span>
                  </span>
                </Swap>
                {story.description ? (
                  <p className="text-[13px] [overflow-wrap:anywhere] text-muted-foreground">
                    {story.description}
                  </p>
                ) : null}
                <Swap
                  value={`${shot.link}`}
                  reduce={reduce}
                  className="text-[13px]"
                >
                  {shot.link ? (
                    <span className="flex items-center gap-1.5">
                      <IconVideo
                        aria-hidden
                        className="size-3.5 text-muted-foreground"
                      />
                      Google Meet
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-muted-foreground/70">
                      <IconLink aria-hidden className="size-3.5" />
                      Sem link
                    </span>
                  )}
                </Swap>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <Slider
              value={at}
              count={versions.length}
              labels={versions.map(
                (entry) => `${entry.who} ${entry.did}, ${entry.when}`
              )}
              onChange={setSelected}
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{versions[0]?.when}</span>
              <span>Agora</span>
            </div>
          </div>
        </div>

        {/* The history, newest first, like the app. */}
        <div className="p-2 sm:p-3">
          <p className="px-3 pt-2 pb-3 text-xs text-muted-foreground">
            Histórico
          </p>
          <ol className="flex flex-col">
            {versions.toReversed().map((entry, reversed) => {
              const index = latest - reversed
              const future = index > at
              const current = index === at
              const first = reversed === 0
              const last = reversed === latest
              return (
                <li key={entry.did}>
                  <button
                    type="button"
                    aria-current={current ? "step" : undefined}
                    onClick={() => setSelected(index)}
                    className={cn(
                      "grid w-full grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 rounded-[10px] px-3 text-left transition-[background-color,opacity,scale] duration-200 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] [@media(hover:hover)]:hover:bg-muted/60",
                      future && "opacity-45",
                      current && "bg-muted/60"
                    )}
                  >
                    <span
                      className={cn(
                        "relative flex justify-center after:absolute after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-border",
                        first && !last && "after:top-4 after:bottom-0",
                        !first && !last && "after:inset-y-0",
                        last && !first && "after:top-0 after:h-4",
                        first && last && "after:hidden"
                      )}
                    >
                      <span
                        className={cn(
                          "relative z-10 mt-3 grid size-7 place-items-center rounded-full text-[10px] font-semibold ring-4 ring-card transition-[background-color,color] duration-200",
                          current
                            ? "bg-foreground text-background"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {entry.initials}
                      </span>
                    </span>
                    <span className="min-w-0 py-3">
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0 text-sm leading-5 text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {entry.who}
                          </span>{" "}
                          {entry.did}
                        </span>
                        <span className="shrink-0 text-xs leading-5 whitespace-nowrap text-muted-foreground">
                          {entry.when}
                        </span>
                      </span>
                      {entry.change ? (
                        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5">
                          <del className="text-muted-foreground line-through decoration-muted-foreground/40">
                            {entry.change.before}
                          </del>
                          <span aria-hidden className="text-muted-foreground">
                            →
                          </span>
                          <ins className="text-foreground no-underline">
                            {entry.change.after}
                          </ins>
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </Section>
  )
}
