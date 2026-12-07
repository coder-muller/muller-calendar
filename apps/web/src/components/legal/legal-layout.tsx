/*
 * The legal pages (/terms, /privacy): one layout that stays mounted while the
 * reader moves between the two documents.
 *
 * Entrance timeline (once per visit to the layout, ms from mount):
 *
 *     0  tabs / title ......... Lead: fade + 8px rise, 260ms
 *    60  description, date,
 *        mode control ......... Support: fade + 6px rise, 260ms
 *   100  "Em resumo" card ..... Support: fade + 4px rise, 260ms
 *        sections ............. Static: no stagger, no whileInView; the page
 *                               is read, not watched
 *
 * Document switch (tab, "Leia também", a cross-document link):
 *     0  tab underline ........ slides between the tabs (shared layoutId, 250ms)
 *     0  old document ......... fades out, 120ms, taken out of the flow at once
 *     0  new document ......... fades in, 180ms, no slide, no entrance replay
 *    The switch is a keyed fade (AnimatePresence popLayout): rapid switches
 *    retarget the same elements and never stack more than one leaving page.
 *
 * Easing is EASE_OUT_STRONG throughout; only transform and opacity move (the
 * details' height is the one measured exception, 250ms).
 * Reduced motion: no movement, no delays, short opacity fades, all together.
 */
import { Link, getRouteApi, useLocation } from "@tanstack/react-router"
import { AnimatePresence, LazyMotion, m, useReducedMotion } from "motion/react"
import { useCallback, useEffect, useMemo, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { LEGAL_DOCUMENTS } from "@/lib/legal/documents"
import type { LegalSlug } from "@/lib/legal/types"
import { EASE_OUT_STRONG } from "@/lib/motion"
import { siteName } from "@/lib/site"

import { LegalDocumentView, type LegalMode } from "./legal-document"
import { LegalSectionsIndex } from "./legal-sections-index"
import { LegalTopBar, PAGE_GUTTER } from "./legal-top-bar"
import { useScrollSpy } from "./use-scroll-spy"

const route = getRouteApi("/_legal")

/** Layout animations (the shared tab underline), loaded after first paint. */
const loadLayoutFeatures = () =>
  import("@/lib/motion-features-max").then((module) => module.default)

const EMPTY: ReadonlySet<string> = new Set()

const TABS: readonly { slug: LegalSlug; to: "/terms" | "/privacy" }[] = [
  { slug: "terms", to: "/terms" },
  { slug: "privacy", to: "/privacy" },
]

/** Title and description of the page, restored when the layout unmounts. */
function useDocumentMeta(slug: LegalSlug) {
  useEffect(() => {
    const doc = LEGAL_DOCUMENTS[slug]
    const previousTitle = document.title
    document.title = `${doc.title} · ${siteName}`

    let meta = document.head.querySelector<HTMLMetaElement>(
      'meta[name="description"]'
    )
    const created = !meta
    if (!meta) {
      meta = document.createElement("meta")
      meta.name = "description"
      document.head.append(meta)
    }
    const previousDescription = meta.content
    meta.content = doc.description

    return () => {
      document.title = previousTitle
      if (created) meta.remove()
      else meta.content = previousDescription
    }
  }, [slug])
}

export function LegalLayout() {
  const { pathname, hash } = useLocation()
  const slug: LegalSlug = pathname.startsWith("/privacy") ? "privacy" : "terms"
  const doc = LEGAL_DOCUMENTS[slug]
  const { getSession } = route.useRouteContext()
  const { ver } = route.useSearch()
  const navigate = route.useNavigate()
  const reduce = useReducedMotion() ?? false
  const mode: LegalMode = ver === "resumo" ? "resumo" : "completo"

  useDocumentMeta(slug)

  // The first document plays the entrance; once the reader has switched, no
  // document does (derived during render, not an effect).
  const [firstSlug] = useState(slug)
  const [switched, setSwitched] = useState(false)
  if (slug !== firstSlug && !switched) setSwitched(true)

  // Sections opened in Resumo mode; forgotten when the document changes.
  const [opened, setOpened] = useState<{
    slug: LegalSlug
    ids: ReadonlySet<string>
  }>({ slug, ids: EMPTY })
  const expanded = opened.slug === slug ? opened.ids : EMPTY

  const toggle = useCallback(
    (id: string) =>
      setOpened((prev) => {
        const next = new Set(prev.slug === slug ? prev.ids : EMPTY)
        if (!next.delete(id)) next.add(id)
        return { slug, ids: next }
      }),
    [slug]
  )
  const reveal = useCallback(
    (id: string) =>
      setOpened((prev) => {
        const base = prev.slug === slug ? prev.ids : EMPTY
        if (base.has(id)) return prev
        return { slug, ids: new Set(base).add(id) }
      }),
    [slug]
  )

  const setMode = useCallback(
    (next: LegalMode) => {
      void navigate({
        // The layout is pathless: "." would resolve to "/", not this page.
        to: slug === "terms" ? "/terms" : "/privacy",
        search: (prev) => ({
          ...prev,
          ver: next === "resumo" ? "resumo" : undefined,
        }),
        hash: true,
        replace: true,
        resetScroll: false,
        hashScrollIntoView: false,
      })
    },
    [navigate, slug]
  )

  const ids = useMemo(() => doc.sections.map((section) => section.id), [doc])
  const active = useScrollSpy(slug, ids)

  const goTo = (id: string) => {
    reveal(id)
    document
      .querySelector(`[data-doc="${slug}"] [id="${id}"]`)
      ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
  }

  return (
    <LazyMotion features={loadLayoutFeatures} strict>
      <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
        <LegalTopBar getSessionLookup={getSession}>
          <LegalSectionsIndex
            sections={doc.sections}
            active={active}
            onSelect={goTo}
          />
        </LegalTopBar>

        <main
          className={cn(
            "mx-auto w-full max-w-[1040px] pt-10 pb-24 sm:pt-16",
            PAGE_GUTTER
          )}
        >
          <m.nav
            aria-label="Documentos"
            initial={{ opacity: 0, y: reduce ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduce ? 0.15 : 0.26,
              ease: EASE_OUT_STRONG,
            }}
            className="flex flex-wrap items-baseline gap-x-8 gap-y-1"
          >
            {TABS.map((tab) => {
              const current = tab.slug === slug
              return (
                <div
                  key={tab.slug}
                  role={current ? "heading" : undefined}
                  aria-level={current ? 1 : undefined}
                  className="relative pb-2"
                >
                  <Link
                    to={tab.to}
                    search={(prev) => prev}
                    resetScroll={false}
                    hashScrollIntoView={false}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "block rounded-md font-display text-3xl leading-tight font-medium tracking-tight [overflow-wrap:anywhere] transition-[color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] sm:text-5xl",
                      current
                        ? "text-foreground"
                        : "text-muted-foreground [@media(hover:hover)]:hover:text-foreground"
                    )}
                  >
                    {LEGAL_DOCUMENTS[tab.slug].title}
                  </Link>
                  {current ? (
                    <m.span
                      aria-hidden
                      layoutId="legal-tab-underline"
                      transition={{
                        duration: reduce ? 0 : 0.25,
                        ease: EASE_OUT_STRONG,
                      }}
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-foreground"
                    />
                  ) : null}
                </div>
              )
            })}
          </m.nav>

          <div className="relative mt-5">
            <AnimatePresence mode="popLayout">
              <m.div
                key={slug}
                initial={switched ? { opacity: 0 } : false}
                animate={{
                  opacity: 1,
                  transition: {
                    duration: reduce ? 0.1 : 0.18,
                    ease: EASE_OUT_STRONG,
                  },
                }}
                exit={{
                  opacity: 0,
                  transition: {
                    duration: reduce ? 0.08 : 0.12,
                    ease: EASE_OUT_STRONG,
                  },
                }}
              >
                <LegalDocumentView
                  slug={slug}
                  mode={mode}
                  hash={hash}
                  expanded={expanded}
                  onToggle={toggle}
                  onReveal={reveal}
                  onModeChange={setMode}
                  play={!switched}
                />
              </m.div>
            </AnimatePresence>
          </div>
        </main>
      </div>
    </LazyMotion>
  )
}
