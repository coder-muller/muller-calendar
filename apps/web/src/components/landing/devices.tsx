/*
 * "No computador e no celular": the month on a desktop window, Thursday on a
 * phone in front of it, and one event that lands on both at the same moment,
 * because a change in the app reaches everyone in real time.
 *
 * Entrance, once, when the stage is 20% in view:
 *
 *      0  desktop window ..... Lead: fade + 16px rise, 600ms
 *    120  phone .............. Support: fade + 28px rise, 700ms; it starts
 *                              while the window still moves (overlap), and
 *                              travels further because it sits in front
 *
 * The loop (only while on screen; still under reduced motion):
 *
 *      0  rest ............... 1.6s
 *   1600  the event .......... pops into the month cell and the phone's day
 *                              together (scale .96 + fade, 220ms), with the
 *                              phone's "Atualizado agora" toast (fade + 4px up)
 *   4600  all of it .......... fades out together (180ms), then rests again
 */
import { m, useReducedMotion } from "motion/react"
import { useRef, type ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { formatMinutes } from "@/lib/calendar/dates"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { calendarById, type CalendarId } from "./sample-week"
import { usePlaying, useSteps } from "./use-loop"

type Pill = { title: string; calendar: CalendarId }

/** Monday 30 Nov to Sunday 3 Jan: the month of December 2026, in weeks. */
const MONTH: readonly { date: number; outside?: boolean; pills: Pill[] }[] = [
  {
    date: 30,
    outside: true,
    pills: [{ title: "Reunião de pauta", calendar: "equipe" }],
  },
  { date: 1, pills: [{ title: "Prazo: réplica", calendar: "prazos" }] },
  { date: 2, pills: [{ title: "Atendimento: Lima", calendar: "clientes" }] },
  { date: 3, pills: [] },
  {
    date: 4,
    pills: [{ title: "Audiência de instrução", calendar: "audiencias" }],
  },
  { date: 5, pills: [] },
  { date: 6, pills: [] },
  {
    date: 7,
    pills: [
      { title: "Reunião de pauta", calendar: "equipe" },
      { title: "Audiência de conciliação", calendar: "audiencias" },
    ],
  },
  {
    date: 8,
    pills: [
      { title: "Reunião com Grupo Vértice", calendar: "clientes" },
      { title: "Audiência de instrução", calendar: "audiencias" },
    ],
  },
  {
    date: 9,
    pills: [
      { title: "Almoço com a equipe", calendar: "geral" },
      { title: "Sustentação oral — TJSP", calendar: "audiencias" },
    ],
  },
  { date: 10, pills: [{ title: "Treinamento: novo CPC", calendar: "equipe" }] },
  {
    date: 11,
    pills: [
      { title: "Revisão de petições", calendar: "geral" },
      { title: "Audiência de julgamento", calendar: "audiencias" },
    ],
  },
  { date: 12, pills: [] },
  { date: 13, pills: [] },
  { date: 14, pills: [{ title: "Reunião de pauta", calendar: "equipe" }] },
  { date: 15, pills: [{ title: "Prazo: contrarrazões", calendar: "prazos" }] },
  {
    date: 16,
    pills: [{ title: "Call com Construtora Alva", calendar: "clientes" }],
  },
  { date: 17, pills: [] },
  { date: 18, pills: [{ title: "Confraternização", calendar: "geral" }] },
  { date: 19, pills: [] },
  { date: 20, pills: [] },
  { date: 21, pills: [{ title: "Reunião de pauta", calendar: "equipe" }] },
  { date: 22, pills: [] },
  { date: 23, pills: [{ title: "Prazo: apelação", calendar: "prazos" }] },
  { date: 24, pills: [] },
  { date: 25, pills: [{ title: "Natal", calendar: "geral" }] },
  { date: 26, pills: [] },
  { date: 27, pills: [] },
  { date: 28, pills: [{ title: "Reunião de pauta", calendar: "equipe" }] },
  { date: 29, pills: [] },
  { date: 30, pills: [{ title: "Fechamento do ano", calendar: "geral" }] },
  { date: 31, pills: [] },
  {
    date: 1,
    outside: true,
    pills: [{ title: "Confraternização Universal", calendar: "geral" }],
  },
  { date: 2, outside: true, pills: [] },
  { date: 3, outside: true, pills: [] },
]

const WEEKDAYS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]
const TODAY = 8
const SYNCED: Pill & { date: number; start: number; minutes: number } = {
  title: "Despacho com o juiz",
  calendar: "audiencias",
  date: 10,
  start: 16 * 60,
  minutes: 60,
}

/** Thursday 10 on the phone, 08:00 to 18:00. */
const PHONE_DAY: readonly (Pill & { start: number; minutes: number })[] = [
  {
    title: "Treinamento: novo CPC",
    calendar: "equipe",
    start: 8 * 60 + 30,
    minutes: 90,
  },
  {
    title: "Assinatura de contrato — Lumen Tech",
    calendar: "clientes",
    start: 14 * 60,
    minutes: 60,
  },
]
const PHONE_FIRST = 8 * 60
const PHONE_SPAN = 10 * 60

const LOOP = [1600, 3000, 400] as const

function MonthPill({ pill, className }: { pill: Pill; className?: string }) {
  const style = calendarColorStyle(calendarById(pill.calendar).color)
  return (
    <span
      className={cn(
        "relative flex h-[18px] min-w-0 items-center overflow-hidden rounded-[4px] border-l-2 bg-card px-1 max-sm:h-1 max-sm:border-l-0",
        style.accent,
        className
      )}
    >
      <span
        className={cn("absolute inset-0", style.soft, "max-sm:opacity-100")}
      />
      <span className="relative truncate text-[10px] font-medium max-sm:hidden">
        {pill.title}
      </span>
    </span>
  )
}

function Pop({ shown, children }: { shown: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        "block transition-[opacity,scale] ease-[var(--ease-out-strong)]",
        shown
          ? "scale-100 opacity-100 duration-[220ms]"
          : "scale-[0.96] opacity-0 duration-[180ms]"
      )}
    >
      {children}
    </span>
  )
}

function Desktop({ synced }: { synced: boolean }) {
  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-8px_rgb(0_0_0/0.08),0_32px_64px_-24px_rgb(0_0_0/0.14)]">
      <div className="flex h-12 items-center gap-3 border-b border-border px-4">
        <span className="font-display text-[15px] font-semibold">
          Dezembro de 2026
        </span>
        <span className="ml-auto flex h-7 items-center gap-0.5 rounded-md bg-muted p-0.5 text-[11px] font-medium text-muted-foreground">
          <span className="px-2">Semana</span>
          <span className="rounded-[6px] bg-foreground px-2 py-1 text-background">
            Mês
          </span>
        </span>
      </div>
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAYS.map((day) => (
          <span
            key={day}
            className="py-1.5 text-center text-[10px] text-muted-foreground"
          >
            {day}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {MONTH.map((cell, index) => (
          <div
            key={`${cell.outside ? "fora" : "dez"}-${cell.date}`}
            className={cn(
              "flex h-[74px] min-w-0 flex-col gap-0.5 border-border p-1 max-sm:h-12 sm:h-[86px]",
              index % 7 !== 0 && "border-l",
              index >= 7 && "border-t",
              cell.outside && "bg-muted/40"
            )}
          >
            <span
              className={cn(
                "mb-0.5 grid size-5 place-items-center self-start rounded-full font-mono text-[10px] tabular-nums",
                cell.outside && "text-muted-foreground",
                cell.date === TODAY &&
                  !cell.outside &&
                  "bg-foreground text-background"
              )}
            >
              {cell.date}
            </span>
            {cell.pills.slice(0, 2).map((pill) => (
              <MonthPill key={pill.title} pill={pill} />
            ))}
            {cell.date === SYNCED.date && !cell.outside ? (
              <Pop shown={synced}>
                <MonthPill pill={SYNCED} />
              </Pop>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}

const at = (minutes: number) =>
  `${((minutes - PHONE_FIRST) / PHONE_SPAN) * 100}%`

function Phone({ synced }: { synced: boolean }) {
  return (
    <div className="overflow-hidden rounded-[30px] bg-foreground p-[5px] shadow-[0_24px_48px_-16px_rgb(0_0_0/0.35),0_8px_16px_-8px_rgb(0_0_0/0.2)] sm:rounded-[38px] sm:p-[6px]">
      <div className="relative flex aspect-[9/18.5] flex-col overflow-hidden rounded-[25px] bg-background sm:rounded-[32px]">
        <div className="flex h-7 shrink-0 items-center justify-between px-5 pt-1 font-mono text-[9px] font-medium tabular-nums sm:h-9 sm:text-[10px]">
          <span>9:32</span>
          <span className="h-3.5 w-14 rounded-full bg-foreground sm:h-4 sm:w-16" />
          <span className="w-6" />
        </div>
        <div className="flex items-baseline gap-1.5 px-4 pt-1 pb-2 sm:pt-2">
          <span className="font-display text-[15px] font-semibold sm:text-lg">
            Quinta
          </span>
          <span className="text-[11px] text-muted-foreground sm:text-xs">
            10 de dez.
          </span>
        </div>
        <div className="relative mx-3 mb-3 min-h-0 flex-1">
          {[10, 12, 14, 16].map((hour) => (
            <span
              key={hour}
              className="absolute inset-x-0 border-t border-dashed border-border"
              style={{ top: at(hour * 60) }}
            >
              <span className="absolute -top-1.5 left-0 bg-background pr-1 font-mono text-[8px] text-muted-foreground tabular-nums">
                {hour}h
              </span>
            </span>
          ))}
          {[...PHONE_DAY, SYNCED].map((event) => {
            const style = calendarColorStyle(calendarById(event.calendar).color)
            const isSynced = event === SYNCED
            return (
              <span
                key={event.title}
                className={cn(
                  "absolute right-0 left-6 overflow-hidden rounded-[6px] border-l-2 bg-card px-1.5 py-1 transition-[opacity,scale] ease-[var(--ease-out-strong)]",
                  style.accent,
                  isSynced &&
                    (synced
                      ? "scale-100 opacity-100 duration-[220ms]"
                      : "scale-[0.96] opacity-0 duration-[180ms]")
                )}
                style={{
                  top: at(event.start),
                  height: `calc(${at(PHONE_FIRST + event.minutes)} - 2px)`,
                  transformOrigin: "top left",
                }}
              >
                <span className={cn("absolute inset-0", style.soft)} />
                <span className="relative block truncate text-[9px] leading-tight font-semibold sm:text-[10px]">
                  {event.title}
                </span>
                <span className="relative block font-mono text-[8px] text-muted-foreground tabular-nums sm:text-[9px]">
                  {formatMinutes(event.start)}
                </span>
              </span>
            )
          })}
        </div>
        <span
          className={cn(
            "absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-foreground px-2.5 py-1 text-[9px] whitespace-nowrap text-background shadow-[0_4px_12px_-4px_rgb(0_0_0/0.3)] transition-[opacity,translate] ease-[var(--ease-out-strong)] sm:bottom-5 sm:text-[10px]",
            synced
              ? "translate-y-0 opacity-100 duration-[220ms]"
              : "translate-y-1 opacity-0 duration-[180ms]"
          )}
        >
          Atualizado agora
        </span>
      </div>
    </div>
  )
}

export function Devices() {
  const reduce = useReducedMotion() ?? false
  const stage = useRef<HTMLDivElement>(null)
  const playing = usePlaying(stage)
  const step = useSteps(playing, LOOP)
  // Still frames (paused or reduced motion) show the event in place.
  const synced = playing ? step === 1 : true

  const rise = (delay: number, y: number, duration: number) => ({
    initial: { opacity: 0, y: reduce ? 0 : y },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.2 },
    transition: {
      duration: reduce ? 0.15 : duration,
      delay: reduce ? 0 : delay,
      ease: EASE_OUT_STRONG,
    },
  })

  return (
    <section
      aria-labelledby="dispositivos-title"
      className="overflow-x-clip px-[max(1rem,env(safe-area-inset-left))] py-20 pr-[max(1rem,env(safe-area-inset-right))] sm:py-28"
    >
      <div className="mx-auto max-w-[1080px]">
        <header className="mx-auto flex max-w-[36rem] flex-col items-center gap-4 text-center">
          <h2
            id="dispositivos-title"
            className="font-display text-[clamp(2rem,4.6vw,3.25rem)] leading-[1.06] font-semibold tracking-[-0.025em] text-balance"
          >
            No computador e no celular.
          </h2>
          <p className="max-w-[30rem] text-base leading-relaxed text-pretty text-muted-foreground sm:text-[17px]">
            O que muda em um aparece no outro na hora, para toda a equipe.
          </p>
        </header>

        <div
          ref={stage}
          aria-hidden
          className="relative mt-12 pb-16 select-none sm:mt-16 sm:pb-20 md:pr-[12%]"
        >
          <m.div {...rise(0, 16, 0.6)}>
            <Desktop synced={synced} />
          </m.div>
          <m.div
            {...rise(0.12, 28, 0.7)}
            className="absolute right-0 bottom-0 w-[42%] max-w-[260px] min-w-[150px] sm:w-[30%] md:right-[2%] md:w-[24%]"
          >
            <Phone synced={synced} />
          </m.div>
        </div>
      </div>
    </section>
  )
}
