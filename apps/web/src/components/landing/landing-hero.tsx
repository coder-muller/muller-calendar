/*
 * Hero: centred, type-led, with the product window below.
 *
 * Entrance timeline (marketing first run, seen once; ms from mount):
 *
 *     0  nav + eyebrow ........ Decoration: fade only, 400ms
 *     0  headline ............. Lead: fade + 12px rise, 600ms
 *    90  sub .................. Support: fade + 8px rise, 600ms
 *   150  CTAs ................. Support: fade + 6px rise, 600ms
 *   220  window ............... Support, last: fade + 16px rise + scale
 *                               0.985 -> 1, 700ms, origin top. It carries the
 *                               grid, so nothing inside rises with it.
 *   670  events + now line .... as the window settles (~450ms after it starts):
 *                               events land as a wave in reading order, gaps
 *                               shrinking 52ms -> ~26ms (8px rise, scale .96);
 *                               the now line draws in (scaleX, from the left)
 *                               together with the first event.
 *
 * Easing is EASE_OUT_STRONG throughout; only transform and opacity move.
 * Reduced motion: no movement, no delays, 150ms opacity, everything at once.
 */
import { Link } from "@tanstack/react-router"
import { m, useReducedMotion } from "motion/react"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { StartButton } from "@/components/start-button"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { WeekWindow } from "./week-window"

/** Fade + rise for the copy blocks; reduced motion is a plain 150ms fade. */
function enter(reduce: boolean, delay: number, y: number) {
  return {
    initial: { opacity: 0, y: reduce ? 0 : y },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduce ? 0.15 : 0.6,
      delay: reduce ? 0 : delay,
      ease: EASE_OUT_STRONG,
    },
  }
}

export function LandingHero() {
  const reduce = useReducedMotion() ?? false

  return (
    <div className="px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-16">
      <section className="mx-auto flex max-w-[1080px] flex-col items-center pt-14 text-center sm:pt-20">
        <m.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{
            duration: reduce ? 0.15 : 0.4,
            ease: EASE_OUT_STRONG,
          }}
          className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-[13px] text-muted-foreground"
        >
          <span aria-hidden className="size-1.5 rounded-full bg-foreground" />
          Agenda compartilhada para equipes
        </m.p>
        <m.h1
          {...enter(reduce, 0, 12)}
          className="font-display text-[clamp(2.75rem,7.2vw,4.5rem)] leading-[1.03] font-semibold tracking-[-0.03em] text-balance [overflow-wrap:anywhere]"
        >
          A agenda da equipe, em um só lugar.
        </m.h1>
        <m.p
          {...enter(reduce, 0.09, 8)}
          className="mt-5 max-w-[35rem] text-[17px] leading-relaxed text-pretty text-muted-foreground sm:text-lg"
        >
          Calendários compartilhados por espaço, acesso por papel e o histórico
          de cada evento. Simples para quem usa, seguro para quem administra.
        </m.p>
        <m.div
          {...enter(reduce, 0.15, 6)}
          className="mt-9 flex flex-wrap items-center justify-center gap-2"
        >
          <StartButton
            className="min-h-11"
            nativeButton={false}
            render={<Link to="/sign-in" />}
          />
          <Link
            to="/sign-in"
            className={cn(
              buttonVariants({ variant: "ghost" }),
              "min-h-11 px-4 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] sm:min-h-9 [@media(hover:hover)]:hover:text-foreground"
            )}
          >
            Entrar <span aria-hidden>→</span>
          </Link>
        </m.div>
      </section>

      <WeekWindow reduce={reduce} />

      <m.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{
          duration: reduce ? 0.15 : 0.5,
          delay: reduce ? 0 : 1.1,
          ease: EASE_OUT_STRONG,
        }}
        className="mx-auto mt-10 max-w-[30rem] text-center text-sm text-balance text-muted-foreground"
      >
        Feito para escritórios, clínicas e equipes que vivem de agenda.
      </m.p>
    </div>
  )
}
