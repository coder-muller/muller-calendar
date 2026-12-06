import { Link } from "@tanstack/react-router"

import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"
import { siteName } from "@/lib/site"

/** Min 44px tap area on touch; hover colour only where hover exists. */
const footerLink = cn(
  "-mx-2 inline-flex min-h-11 items-center rounded-md px-2 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:text-foreground sm:min-h-9",
  "[@media(hover:hover)]:hover:text-foreground"
)

export function LandingFooter() {
  return (
    <footer className="border-t border-border px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm text-muted-foreground">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-2 font-medium text-foreground">
            <LogoMark className="size-[18px]" />
            {siteName}
          </span>
          <span>© 2026 · Código aberto (MIT)</span>
        </div>
        <nav
          aria-label="Rodapé"
          className="flex flex-wrap items-center gap-x-4"
        >
          <Link to="/sign-in" className={footerLink}>
            Entrar
          </Link>
          <a
            href="https://github.com/coder-muller/muller-calendar"
            target="_blank"
            rel="noreferrer"
            className={footerLink}
          >
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  )
}
