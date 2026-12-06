import { Link } from "@tanstack/react-router"
import { m, useReducedMotion } from "motion/react"
import { useEffect, useRef, useState } from "react"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"
import { EASE_OUT_STRONG } from "@/lib/motion"
import { siteName } from "@/lib/site"

/**
 * True once the page has scrolled past a 1px sentinel at its top. An
 * IntersectionObserver fires only when that edge is crossed, so scrolling
 * never re-renders.
 */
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
 * Sticky, translucent top bar. The hairline appears only once content scrolls
 * under it, so it stays clean over the hero.
 */
export function LandingNav() {
  const reduce = useReducedMotion() ?? false
  const { sentinel, scrolled } = useScrolled()

  return (
    <>
      <div
        ref={sentinel}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 h-px w-px"
      />
      <m.header
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduce ? 0.15 : 0.4, ease: EASE_OUT_STRONG }}
        className={cn(
          // The border is always 1px (transparent at rest), so the hairline
          // never shifts layout. The blur only exists once content scrolls
          // under the bar: at rest there is nothing behind it to blur.
          "sticky top-0 z-40 border-b pt-[env(safe-area-inset-top)] transition-[border-color] duration-200 ease-[var(--ease-out-strong)]",
          scrolled
            ? "border-border bg-background/80 backdrop-blur-[8px]"
            : "border-transparent bg-background"
        )}
      >
        <div className="mx-auto flex min-h-16 w-full max-w-[1120px] items-center justify-between gap-2 px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] [@media(max-height:500px)]:min-h-12">
          <Link
            to="/"
            className="-ml-2 flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 text-[15px] font-semibold tracking-tight whitespace-nowrap transition-transform duration-150 ease-[var(--ease-out-strong)] outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
          >
            <LogoMark className="size-[22px] shrink-0" />
            <span className="min-w-0 truncate">{siteName}</span>
          </Link>
          <nav
            aria-label="Principal"
            className="flex shrink-0 items-center gap-1"
          >
            <Link
              to="/sign-in"
              className={cn(
                buttonVariants({ variant: "ghost" }),
                "min-h-11 px-4 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] max-[400px]:hidden sm:min-h-9 [@media(hover:hover)]:hover:text-foreground"
              )}
            >
              Entrar
            </Link>
            <Link
              to="/sign-in"
              className={cn(
                buttonVariants({ size: "sm" }),
                "min-h-11 px-3.5 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] sm:min-h-8"
              )}
            >
              Começar agora
            </Link>
          </nav>
        </div>
      </m.header>
    </>
  )
}
