import {
  IconArrowRight,
  IconChevronDown,
  IconCookie,
  IconDoorExit,
  IconEyeOff,
  IconGift,
  IconShieldCheck,
  IconTrash,
  IconUserCheck,
  IconUsers,
} from "@tabler/icons-react"
import { Link } from "@tanstack/react-router"
import { m, useReducedMotion } from "motion/react"
import { useLayoutEffect, useRef, useState, type ComponentType } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { LEGAL_CONTACT_EMAIL } from "@/lib/legal/contact"
import { LEGAL_DOCUMENTS } from "@/lib/legal/documents"
import type { LegalSection, LegalSlug } from "@/lib/legal/types"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { LegalBlocks } from "./legal-blocks"
import { LegalInline } from "./legal-inline"
import { formatLegalDate } from "./legal-text"

export type LegalMode = "resumo" | "completo"

/** Sections clear the sticky bar (3.5rem + the notch) with air. */
const SECTION_SCROLL_MARGIN = "scroll-mt-[calc(env(safe-area-inset-top)+5rem)]"

const HIGHLIGHT_ICONS: Record<
  LegalSlug,
  readonly ComponentType<{ className?: string }>[]
> = {
  terms: [IconGift, IconUserCheck, IconUsers, IconDoorExit],
  privacy: [IconShieldCheck, IconEyeOff, IconCookie, IconTrash],
}

/** The section number: muted, fixed-width digits. */
export function SectionNumber({
  n,
  className,
}: {
  n: number
  className?: string
}) {
  return (
    <span className={cn("text-muted-foreground tabular-nums", className)}>
      {n}
    </span>
  )
}

/**
 * Resumo | Completo. The thumb is one element that slides by a transform, so
 * a second tap mid-slide simply retargets it.
 */
function ModeControl({
  mode,
  onChange,
}: {
  mode: LegalMode
  onChange: (mode: LegalMode) => void
}) {
  const options: readonly { value: LegalMode; label: string }[] = [
    { value: "resumo", label: "Resumo" },
    { value: "completo", label: "Completo" },
  ]
  return (
    <fieldset className="relative m-0 grid w-full max-w-64 min-w-0 grid-cols-2 rounded-lg border-0 bg-muted p-0.5">
      <legend className="sr-only">Modo de leitura</legend>
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-card shadow-xs ring-1 ring-border transition-transform duration-200 ease-[var(--ease-out-strong)] motion-reduce:transition-none",
          mode === "completo" && "translate-x-full"
        )}
      />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={mode === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "relative min-h-11 rounded-md px-3 text-sm font-medium transition-[color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] [@media(pointer:fine)]:min-h-9",
            mode === option.value
              ? "text-foreground"
              : "text-muted-foreground [@media(hover:hover)]:hover:text-foreground"
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  )
}

function Section({
  section,
  index,
  mode,
  open,
  onToggle,
}: {
  section: LegalSection
  index: number
  mode: LegalMode
  open: boolean
  onToggle: () => void
}) {
  const complete = mode === "completo"
  const shown = complete || open
  const detailsId = `${section.id}-details`

  return (
    <section
      id={section.id}
      aria-labelledby={`${section.id}-title`}
      className={cn(
        "grid gap-x-12 gap-y-5 border-t border-border py-8 sm:py-10",
        SECTION_SCROLL_MARGIN,
        complete &&
          "md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-x-16"
      )}
    >
      <div
        className={cn(
          complete &&
            "md:self-start md:[@media(min-height:22rem)]:sticky md:[@media(min-height:22rem)]:top-[calc(env(safe-area-inset-top)+5rem)]"
        )}
      >
        <h2
          id={`${section.id}-title`}
          className="flex gap-2.5 text-base leading-snug font-medium"
        >
          <SectionNumber n={index + 1} className="shrink-0" />
          <span className="min-w-0 text-balance [overflow-wrap:anywhere]">
            {section.title}
          </span>
        </h2>
        <p
          className={cn(
            "mt-3 max-w-[34ch] font-display leading-snug font-medium tracking-tight text-balance text-foreground",
            complete ? "text-xl" : "text-2xl sm:text-[1.75rem]"
          )}
        >
          <LegalInline text={section.summary} />
        </p>
        {complete ? null : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={onToggle}
            className="mt-2 -ml-2 flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground transition-[color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] [@media(hover:hover)]:hover:text-foreground"
          >
            {open ? "Ocultar detalhes" : "Ler detalhes"}
            <IconChevronDown
              aria-hidden
              className={cn(
                "size-4 transition-transform duration-200 ease-[var(--ease-out-strong)] motion-reduce:transition-none",
                open && "rotate-180"
              )}
            />
          </button>
        )}
      </div>

      {/* grid-rows 0fr -> 1fr: a measured-height reveal that retargets when
          toggled again mid-way. Hidden details are inert (no focus, no AT). */}
      <div
        id={detailsId}
        inert={!shown}
        className={cn(
          "grid min-w-0 transition-[grid-template-rows,opacity] duration-[250ms] ease-[var(--ease-out-strong)] motion-reduce:transition-none",
          shown ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0",
          !complete && "-mt-5"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <LegalBlocks
            blocks={section.blocks}
            className={cn("text-foreground/80", !complete && "pt-5")}
          />
        </div>
      </div>
    </section>
  )
}

/** The quiet end: where to ask, and the other document. */
function LegalEnd({ slug }: { slug: LegalSlug }) {
  const other: LegalSlug = slug === "terms" ? "privacy" : "terms"
  const otherDoc = LEGAL_DOCUMENTS[other]
  return (
    <footer className="border-t border-border pt-8">
      <p className="text-sm text-muted-foreground">
        <LegalInline
          text={`Dúvidas? Escreva para [${LEGAL_CONTACT_EMAIL}](mailto:${LEGAL_CONTACT_EMAIL}).`}
        />
      </p>
      <Link
        to={other === "terms" ? "/terms" : "/privacy"}
        search={(prev) => prev}
        resetScroll={false}
        hashScrollIntoView={false}
        className="mt-6 flex items-center justify-between gap-4 rounded-lg border border-border bg-card p-5 transition-[background-color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] [@media(hover:hover)]:hover:bg-muted/50"
      >
        <span className="min-w-0">
          <span className="block text-sm text-muted-foreground">
            Leia também
          </span>
          <span className="mt-1 block font-medium text-foreground">
            {otherDoc.title}
          </span>
          <span className="mt-1 block max-w-[52ch] text-sm leading-relaxed text-pretty text-muted-foreground">
            {otherDoc.description}
          </span>
        </span>
        <IconArrowRight
          aria-hidden
          className="size-5 shrink-0 text-muted-foreground"
        />
      </Link>
    </footer>
  )
}

/**
 * One document: description and meta, the mode control, "Em resumo", the
 * sections and the end. `play` (frozen at mount) runs the first-visit
 * entrance of its groups; later mounts (a document switch) only crossfade as
 * a whole, which the layout does.
 */
export function LegalDocumentView({
  slug,
  mode,
  hash,
  expanded,
  onToggle,
  onReveal,
  onModeChange,
  play: playProp,
}: {
  slug: LegalSlug
  mode: LegalMode
  hash: string
  expanded: ReadonlySet<string>
  onToggle: (id: string) => void
  onReveal: (id: string) => void
  onModeChange: (mode: LegalMode) => void
  play: boolean
}) {
  const doc = LEGAL_DOCUMENTS[slug]
  const reduce = useReducedMotion() ?? false
  const [play] = useState(playProp)
  const root = useRef<HTMLDivElement>(null)
  const landed = useRef(false)
  const icons = HIGHLIGHT_ICONS[slug]

  // Land on the linked section inside THIS document (the other one may still
  // be fading out with the same ids), or at the top after a switch. A layout
  // effect: the scroll happens before the first paint, so a deep link never
  // flashes the top of the page first.
  useLayoutEffect(() => {
    const fresh = !landed.current
    landed.current = true
    const target = hash
      ? root.current?.querySelector(`[id="${CSS.escape(hash)}"]`)
      : null
    if (target) {
      onReveal(hash)
      target.scrollIntoView()
    } else if (fresh && !play) {
      window.scrollTo({ top: 0 })
    }
  }, [hash, play, onReveal])

  const support = (delay: number, y: number) => ({
    initial: play ? { opacity: 0, y: reduce ? 0 : y } : (false as const),
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduce ? 0.15 : 0.26,
      delay: reduce ? 0 : delay,
      ease: EASE_OUT_STRONG,
    },
  })

  return (
    <div ref={root} data-doc={slug}>
      <m.div {...support(0.06, 6)}>
        <p className="max-w-[56ch] text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
          {doc.description}
        </p>
        <p className="mt-4 text-sm text-muted-foreground tabular-nums">
          Última atualização: {formatLegalDate(doc.updatedAt)} · Versão{" "}
          {doc.version}
        </p>
        <div className="mt-5">
          <ModeControl mode={mode} onChange={onModeChange} />
        </div>
      </m.div>

      <m.section
        aria-labelledby={`${slug}-em-resumo`}
        {...support(0.1, 4)}
        className="mt-10 rounded-lg border border-border bg-card p-5 sm:p-6"
      >
        <h2 id={`${slug}-em-resumo`} className="text-base font-medium">
          Em resumo
        </h2>
        <ul className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-2">
          {doc.highlights.map((item, index) => {
            const Icon = icons[index % icons.length] ?? IconShieldCheck
            return (
              <li key={item} className="flex gap-3">
                <Icon
                  aria-hidden
                  className="mt-[3px] size-[18px] shrink-0 text-muted-foreground"
                />
                <p className="text-[15px] leading-relaxed text-pretty [overflow-wrap:anywhere] text-foreground/80">
                  <LegalInline text={item} />
                </p>
              </li>
            )
          })}
        </ul>
      </m.section>

      <div className="mt-12">
        {doc.sections.map((section, index) => (
          <Section
            key={section.id}
            section={section}
            index={index}
            mode={mode}
            open={expanded.has(section.id)}
            onToggle={() => onToggle(section.id)}
          />
        ))}
      </div>

      <LegalEnd slug={slug} />
    </div>
  )
}
