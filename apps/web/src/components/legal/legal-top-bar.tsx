import { Link } from "@tanstack/react-router"
import { m, useScroll } from "motion/react"
import { useEffect, useRef, useState } from "react"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"
import { DEFAULT_AFTER_SIGN_IN } from "@/lib/auth/safe-next"
import type { getSession } from "@/lib/auth/session"
import { siteName } from "@/lib/site"

import type { ReactNode } from "react"

/** Page gutters: safe-area aware on both sides. */
export const PAGE_GUTTER =
  "px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"

/** True once the page has scrolled past a sentinel at its top (no scroll listener). */
function useScrolled() {
  const sentinel = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const node = sentinel.current
    if (!node) return undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setScrolled(!entry.isIntersecting)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return { sentinel, scrolled }
}

/**
 * Whether someone is signed in, asked after first paint: the page never waits
 * for it. The answer is the router's cached lookup, so it is usually free.
 */
function useSignedIn(lookup: typeof getSession) {
  const [signedIn, setSignedIn] = useState(false)
  useEffect(() => {
    let live = true
    lookup()
      .then((session) => {
        if (live) setSignedIn(Boolean(session))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [lookup])
  return signedIn
}

/**
 * Sticky, translucent bar: the logo home on the left; the section index and
 * the way back (sign in, or open the app when already signed in) on the right.
 * The hairline appears once content scrolls under it, and a 1px reading line
 * grows along its bottom edge (scaleX from the left, a Motion value, so no
 * React render per scroll).
 */
export function LegalTopBar({
  getSessionLookup,
  children,
}: {
  getSessionLookup: typeof getSession
  children?: ReactNode
}) {
  const { sentinel, scrolled } = useScrolled()
  const signedIn = useSignedIn(getSessionLookup)
  const { scrollYProgress } = useScroll()

  return (
    <>
      <div
        ref={sentinel}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 h-px w-px"
      />
      <header
        className={cn(
          "sticky top-0 z-40 border-b pt-[env(safe-area-inset-top)] transition-[border-color] duration-200 ease-[var(--ease-out-strong)]",
          scrolled
            ? "border-border bg-background/80 backdrop-blur-[8px]"
            : "border-transparent bg-background"
        )}
      >
        <div
          className={cn(
            "mx-auto flex min-h-14 w-full max-w-[1040px] items-center justify-between gap-2",
            PAGE_GUTTER
          )}
        >
          <Link
            to="/"
            className="-ml-2 flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 text-[15px] font-semibold tracking-tight whitespace-nowrap transition-transform duration-150 ease-[var(--ease-out-strong)] outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
          >
            <LogoMark className="size-[22px] shrink-0" />
            <span className="min-w-0 truncate">{siteName}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-0.5">
            {children}
            <Link
              to={signedIn ? DEFAULT_AFTER_SIGN_IN : "/sign-in"}
              className={backLink}
            >
              {/* The longer label is always laid out (invisible), so the
                  session answer swaps the words without moving the bar. */}
              <span className="grid justify-items-center">
                <span aria-hidden className="invisible col-start-1 row-start-1">
                  Abrir o app
                </span>
                <span className="col-start-1 row-start-1">
                  {signedIn ? "Abrir o app" : "Entrar"}
                </span>
              </span>
            </Link>
          </div>
        </div>
        <m.div
          aria-hidden
          style={{ scaleX: scrollYProgress }}
          className="absolute inset-x-0 bottom-[-1px] h-px origin-left bg-foreground/60 will-change-transform"
        />
      </header>
    </>
  )
}

const backLink = cn(
  buttonVariants({ variant: "ghost" }),
  "-mr-2 min-h-11 px-2 whitespace-nowrap text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] sm:px-3 [@media(hover:hover)]:hover:text-foreground [@media(pointer:fine)]:min-h-9"
)
