/*
 * "Cada pessoa vê o que precisa": pick a member and the week redraws as they
 * see it. Calendars they can't see take their events out; read-only ones put
 * a lock on them. The sentence under the card says what that means for the
 * event the page is following.
 *
 * Timeline of a member change (all CSS transitions, so a fast second click
 * retargets instead of queueing):
 *
 *     0  selection pill ...... slides to the member, 220ms
 *     0  access labels ....... swap in place (fade + 4px), 160ms
 *     0  events .............. hidden ones fade + shrink to .94, 220ms;
 *                              locks fade in, 200ms
 *     0  sentence ............ cross-fades with a 2px blur, 150ms
 *
 * Everything answers the same click, so it all starts together.
 *
 * Explanation, once per visit: when the card is half in view and nobody has
 * touched it, the selection walks Ana → Bruno → Carla (1.4s apart) and stops.
 */
import { IconEyeOff, IconLock, IconPencil } from "@tabler/icons-react"
import { AnimatePresence, m } from "motion/react"
import { useEffect, useRef, useState, type KeyboardEvent } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { MiniWeek, type EventLook } from "./mini-week"
import { CALENDARS, type CalendarId } from "./sample-week"
import { DEMO_CARD, Section } from "./section"
import { useStory } from "./story"
import { useSeenOnce, useTouched } from "./use-demo"

type Level = "edit" | "view" | "hidden"

const LEVEL_LABEL: Record<Level, string> = {
  edit: "Cria eventos",
  view: "Só vê",
  hidden: "Oculto",
}

type Member = {
  id: string
  name: string
  initials: string
  preset: string
  access: Record<CalendarId, Level>
}

const MEMBERS: readonly Member[] = [
  {
    id: "ana",
    name: "Ana Almeida",
    initials: "AA",
    preset: "Acesso total",
    access: {
      geral: "edit",
      audiencias: "edit",
      prazos: "edit",
      clientes: "edit",
      equipe: "edit",
    },
  },
  {
    id: "bruno",
    name: "Bruno Costa",
    initials: "BC",
    preset: "Básico",
    access: {
      geral: "edit",
      audiencias: "view",
      prazos: "view",
      clientes: "edit",
      equipe: "edit",
    },
  },
  {
    id: "carla",
    name: "Carla Mendes",
    initials: "CM",
    preset: "Personalizado",
    access: {
      geral: "view",
      audiencias: "hidden",
      prazos: "view",
      clientes: "hidden",
      equipe: "edit",
    },
  },
]

const STEP_MS = 1400
const FIRST_STEP_MS = 900

function sentence(member: Member, title: string, level: Level) {
  const first = member.name.split(" ")[0]
  const event = (
    <span className="font-medium [overflow-wrap:anywhere] text-foreground">
      “{title}”
    </span>
  )
  if (level === "edit")
    return (
      <>
        {first} pode criar e editar eventos como {event}.
      </>
    )
  if (level === "view")
    return (
      <>
        {first} vê {event}, mas não pode alterar.
      </>
    )
  return (
    <>
      Para {first}, {event} nem aparece na agenda.
    </>
  )
}

const LEVEL_ICON: Record<Level, typeof IconPencil> = {
  edit: IconPencil,
  view: IconLock,
  hidden: IconEyeOff,
}

export function AccessDemo({ reduce }: { reduce: boolean }) {
  const { events, story } = useStory()
  const [index, setIndex] = useState(0)
  const member = MEMBERS[index] ?? MEMBERS[0]
  const card = useRef<HTMLDivElement>(null)
  const seen = useSeenOnce(card)
  const touched = useTouched(card)
  const radios = useRef<(HTMLButtonElement | null)[]>([])

  // One walk through the members, unless someone takes the controls first.
  useEffect(() => {
    if (!seen || touched || reduce) return undefined
    const timers = MEMBERS.slice(1).map((_, step) =>
      setTimeout(() => setIndex(step + 1), FIRST_STEP_MS + step * STEP_MS)
    )
    return () => timers.forEach(clearTimeout)
  }, [seen, touched, reduce])

  const look = (event: { calendar: CalendarId }): EventLook => {
    const level = member.access[event.calendar]
    return level === "hidden"
      ? "hidden"
      : level === "view"
        ? "locked"
        : "normal"
  }

  const onRadioKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0
    if (!delta) return
    event.preventDefault()
    const next = (index + delta + MEMBERS.length) % MEMBERS.length
    setIndex(next)
    radios.current[next]?.focus()
  }

  const storyLevel = story ? member.access[story.calendar] : null

  return (
    <Section
      id="acesso"
      title="Cada pessoa vê o que precisa."
      body="Escolha, calendário por calendário, quem cria eventos, quem só vê e para quem ele nem existe. Sem papéis para administrar."
    >
      <div
        ref={card}
        className={cn(
          DEMO_CARD,
          "grid overflow-hidden lg:grid-cols-[232px_220px_minmax(0,1fr)]"
        )}
      >
        {/* Members. */}
        <div className="border-b border-border p-2 lg:border-r lg:border-b-0">
          <p className="px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground">
            Membros
          </p>
          <div
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a roving radiogroup: its radios take focus
            role="radiogroup"
            tabIndex={-1}
            aria-label="Ver a agenda como"
            onKeyDown={onRadioKey}
            className="relative grid grid-cols-3 gap-1 [--along-x:1] [--along-y:0] lg:grid-cols-1 lg:[--along-x:0] lg:[--along-y:1]"
          >
            {/* The selection is one pill that travels: rows are equal. */}
            <span
              aria-hidden
              className="pointer-events-none absolute top-0 left-0 h-full w-[calc((100%-0.5rem)/3)] rounded-[10px] bg-muted transition-transform duration-[220ms] ease-[var(--ease-out-strong)] motion-reduce:transition-none lg:h-[calc((100%-0.5rem)/3)] lg:w-full"
              style={{
                transform: `translate(calc(${index} * (100% + 0.25rem) * var(--along-x, 1)), calc(${index} * (100% + 0.25rem) * var(--along-y, 0)))`,
              }}
            />
            {MEMBERS.map((option, optionIndex) => {
              const checked = optionIndex === index
              return (
                <button
                  key={option.id}
                  ref={(node) => {
                    radios.current[optionIndex] = node
                  }}
                  type="button"
                  // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a styled radio with roving tabindex
                  role="radio"
                  aria-checked={checked}
                  tabIndex={checked ? 0 : -1}
                  onClick={() => setIndex(optionIndex)}
                  className="relative flex min-h-14 min-w-0 flex-col items-center gap-1.5 rounded-[10px] px-2 py-2 text-center transition-transform duration-150 ease-[var(--ease-out-strong)] outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] lg:flex-row lg:gap-2.5 lg:px-2.5 lg:text-left"
                >
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-semibold transition-[background-color,color] duration-200",
                      checked
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {option.initials}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[13px] leading-5 font-medium">
                      <span className="lg:hidden">
                        {option.name.split(" ")[0]}
                      </span>
                      <span className="max-lg:hidden">{option.name}</span>
                    </span>
                    <span className="truncate text-xs leading-4 text-muted-foreground">
                      {option.preset}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Calendar access for the chosen member. */}
        <div className="border-b border-border p-2 lg:border-r lg:border-b-0">
          <p className="px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground">
            Calendários
          </p>
          <ul className="grid gap-px sm:grid-cols-2 lg:grid-cols-1">
            {CALENDARS.map((calendar) => {
              const level = member.access[calendar.id]
              const Icon = LEVEL_ICON[level]
              return (
                <li
                  key={calendar.id}
                  className="flex h-9 min-w-0 items-center gap-2.5 px-2.5 text-[13px]"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 rounded-full transition-opacity duration-200",
                      calendarColorStyle(calendar.color).dot,
                      level === "hidden" && "opacity-35"
                    )}
                  />
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate transition-colors duration-200",
                      level === "hidden" && "text-muted-foreground"
                    )}
                  >
                    {calendar.name}
                  </span>
                  <span className="grid shrink-0 justify-items-end text-xs text-muted-foreground">
                    <AnimatePresence initial={false} mode="popLayout">
                      <m.span
                        key={level}
                        initial={{ opacity: 0, y: reduce ? 0 : 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: reduce ? 0 : -4 }}
                        transition={{ duration: 0.16, ease: EASE_OUT_STRONG }}
                        className="col-start-1 row-start-1 flex items-center gap-1 whitespace-nowrap"
                      >
                        <Icon aria-hidden className="size-3" />
                        {LEVEL_LABEL[level]}
                      </m.span>
                    </AnimatePresence>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>

        {/* The week as they see it. */}
        <div className="flex min-w-0 flex-col p-4 sm:p-5">
          <p className="flex items-center gap-2 pb-3 text-xs text-muted-foreground">
            A agenda de{" "}
            <span className="font-medium text-foreground">{member.name}</span>
          </p>
          <MiniWeek
            events={events}
            look={look}
            highlight={story?.id}
            className="h-[300px] sm:h-[320px]"
          />
        </div>
      </div>

      <p
        aria-live="polite"
        className="mx-auto mt-6 grid min-h-10 max-w-[36rem] text-center text-sm text-balance text-muted-foreground"
      >
        <AnimatePresence initial={false} mode="popLayout">
          {story && storyLevel ? (
            <m.span
              key={`${member.id}-${storyLevel}-${story.id}`}
              initial={{ opacity: 0, filter: reduce ? "none" : "blur(2px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: reduce ? "none" : "blur(2px)" }}
              transition={{ duration: 0.15, ease: EASE_OUT_STRONG }}
              className="col-start-1 row-start-1"
            >
              {sentence(member, story.title, storyLevel)}
            </m.span>
          ) : null}
        </AnimatePresence>
      </p>
    </Section>
  )
}
