import { Link } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"
import { DEFAULT_AFTER_SIGN_IN } from "@/lib/auth/safe-next"
import type { getSession } from "@/lib/auth/session"
import { siteName } from "@/lib/site"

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

const navLink = cn(
  "inline-flex min-h-11 items-center rounded-md px-1.5 text-[13px] whitespace-nowrap text-muted-foreground transition-[color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] aria-[current=page]:text-foreground sm:px-3 [@media(hover:hover)]:hover:text-foreground [@media(pointer:fine)]:min-h-9"
)

const pill = cn(
  buttonVariants({ size: "sm" }),
  "min-h-11 rounded-full px-3.5 text-[13px] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] [@media(pointer:fine)]:min-h-8"
)

/**
 * Sticky bar in the manner of Linear's: the logo on the left, the two
 * documents, a divider and the way in on the right. The hairline appears once
 * content scrolls under it.
 *
 * Guest and signed-in actions share one grid cell (the hidden one keeps its
 * size; each carries its own divider), so the answer to the session lookup never moves the bar.
 */
export function LegalTopBar({
  getSessionLookup,
}: {
  getSessionLookup: typeof getSession
}) {
  const { sentinel, scrolled } = useScrolled()
  const signedIn = useSignedIn(getSessionLookup)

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
            "mx-auto flex min-h-14 w-full max-w-[1290px] items-center justify-between gap-2 [@media(max-height:500px)]:min-h-12 [@media(min-width:640px)_and_(min-height:501px)]:min-h-[72px]",
            PAGE_GUTTER
          )}
        >
          <Link
            to="/"
            aria-label={siteName}
            className="-ml-2 flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 text-[15px] font-semibold tracking-tight whitespace-nowrap transition-[scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
          >
            <LogoMark className="size-[22px] shrink-0" />
            <span className="min-w-0 truncate max-[420px]:hidden">
              {siteName}
            </span>
          </Link>

          <nav aria-label="Principal" className="flex shrink-0 items-center">
            <Link to="/terms" className={navLink}>
              <span className="max-sm:hidden">Termos de Uso</span>
              <span className="sm:hidden">Termos</span>
            </Link>
            <Link to="/privacy" className={navLink}>
              Privacidade
            </Link>
            <div className="grid justify-items-end">
              <div
                className={cn(
                  "col-start-1 row-start-1 flex items-center sm:gap-1",
                  signedIn && "invisible"
                )}
              >
                <span
                  aria-hidden
                  className="mx-1.5 h-4 w-px shrink-0 bg-border sm:mx-3"
                />
                <Link to="/sign-in" className={navLink}>
                  Entrar
                </Link>
                <Link to="/sign-in" className={cn(pill, "max-[420px]:hidden")}>
                  Começar agora
                </Link>
              </div>
              <div
                className={cn(
                  "col-start-1 row-start-1 flex items-center",
                  !signedIn && "invisible"
                )}
              >
                <span
                  aria-hidden
                  className="mx-1.5 h-4 w-px shrink-0 bg-border sm:mx-3"
                />
                <Link to={DEFAULT_AFTER_SIGN_IN} className={pill}>
                  Abrir o app
                </Link>
              </div>
            </div>
          </nav>
        </div>
      </header>
    </>
  )
}
