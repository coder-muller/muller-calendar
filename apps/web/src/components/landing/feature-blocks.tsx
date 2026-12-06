/*
 * Feature blocks: three text + mockup rows, each revealed once on scroll.
 *
 * Entrance timeline (marketing, seen once; ms from the moment the element
 * crosses the viewport, 80px inside the edge). Each block runs it on its own,
 * so a block far down the page plays when it arrives, not at page load:
 *
 *     0  text .......... Lead: fade + 12px rise, 600ms
 *    80  mockup ........ Support: fade + 16px rise, 700ms. It overlaps the
 *                        text instead of waiting for it, and carries
 *                        everything inside, so nothing in it moves alone.
 *
 * Easing is EASE_OUT_STRONG; only transform and opacity move.
 * Reduced motion: no movement, no delay, 150ms opacity.
 */
import type { ReactNode } from "react"
import { m, useReducedMotion } from "motion/react"

import { FeatureHistory } from "@/components/landing/feature-history"
import { FeatureRoles } from "@/components/landing/feature-roles"
import { MOD } from "@/components/search/modifier"
import {
  ExportFormats,
  FeatureSearch,
} from "@/components/landing/feature-search"
import { EASE_OUT_STRONG } from "@/lib/motion"

type Block = {
  id: string
  eyebrow: string
  title: string
  body: string
  mockup: ReactNode
  /** Quiet extra under the mockup card, revealed with it. */
  aside?: ReactNode
}

const BLOCKS: readonly Block[] = [
  {
    id: "roles",
    eyebrow: "Espaços e papéis",
    title: "Cada pessoa vê o que precisa.",
    body: "Cada espaço tem seus calendários. O papel define, calendário a calendário, quem vê, quem edita e o que fica oculto.",
    mockup: <FeatureRoles />,
  },
  {
    id: "search",
    eyebrow: "Busca e exportação",
    title: "Encontre qualquer evento em segundos.",
    body: `${MOD}K pesquisa títulos, descrições e links em todos os calendários. Exporte a agenda em PDF, Excel ou Word.`,
    mockup: <FeatureSearch />,
    aside: <ExportFormats />,
  },
  {
    id: "history",
    eyebrow: "Histórico",
    title: "Nada se perde.",
    body: "Cada alteração guarda quem fez e o que mudou, do antes ao depois. O espaço mantém um registro de auditoria completo.",
    mockup: <FeatureHistory />,
  },
]

const VIEWPORT = { once: true, margin: "-80px" } as const

/** Same soft layered shadow as the hero window. */
const CARD =
  "overflow-hidden rounded-[14px] border border-border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-8px_rgb(0_0_0/0.08),0_32px_64px_-24px_rgb(0_0_0/0.14)]"

function FeatureBlock({ block, reduce }: { block: Block; reduce: boolean }) {
  const reveal = (delay: number, y: number, duration: number) => ({
    initial: { opacity: 0, y: reduce ? 0 : y },
    whileInView: { opacity: 1, y: 0 },
    viewport: VIEWPORT,
    transition: {
      duration: reduce ? 0.15 : duration,
      delay: reduce ? 0 : delay,
      ease: EASE_OUT_STRONG,
    },
  })

  return (
    <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-x-12">
      <m.div {...reveal(0, 12, 0.6)} className="min-w-0 lg:col-span-5">
        <p className="text-[13px] font-medium text-muted-foreground">
          {block.eyebrow}
        </p>
        <h2 className="mt-3 font-display text-[clamp(1.875rem,3.6vw,2.75rem)] leading-[1.08] font-semibold tracking-[-0.025em] text-balance [overflow-wrap:anywhere]">
          {block.title}
        </h2>
        <p className="mt-4 max-w-[26rem] text-[17px] leading-relaxed text-pretty text-muted-foreground">
          {block.body}
        </p>
      </m.div>

      {/* Decorative: the words beside it say everything it shows. */}
      <m.div
        {...reveal(0.08, 16, 0.7)}
        aria-hidden
        inert
        className="pointer-events-none min-w-0 select-none lg:col-span-7"
      >
        <div className={CARD}>{block.mockup}</div>
        {block.aside}
      </m.div>
    </div>
  )
}

export function FeatureBlocks() {
  const reduce = useReducedMotion() ?? false

  return (
    <section className="mx-auto flex w-full max-w-[1120px] flex-col gap-16 px-[max(1rem,env(safe-area-inset-left))] py-16 pr-[max(1rem,env(safe-area-inset-right))] sm:gap-24 sm:py-24 lg:gap-32">
      {BLOCKS.map((block) => (
        <FeatureBlock key={block.id} block={block} reduce={reduce} />
      ))}
    </section>
  )
}
