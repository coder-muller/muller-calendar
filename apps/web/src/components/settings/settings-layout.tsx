import type { ComponentType } from "react"
import { Link, Outlet, useLocation } from "@tanstack/react-router"
import {
  IconAdjustmentsHorizontal,
  IconArrowLeft,
  IconMail,
  IconShieldCheck,
  IconUser,
  IconUsers,
} from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { can, useCurrentSpace, useMyInvitations } from "@/lib/spaces/queries"
import type { CurrentSpace } from "@/lib/spaces/types"

type SettingsPath =
  | "/settings/space"
  | "/settings/members"
  | "/settings/roles"
  | "/settings/account"
  | "/settings/invitations"

type NavEntry = {
  to: SettingsPath
  label: string
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>
  /** Hidden from people whose role cannot open the screen. */
  visible?: (me: CurrentSpace["me"]) => boolean
  badge?: "invitations"
}

/**
 * Two groups, by whose settings they are: the space's (shared by everyone in
 * it) and yours (follow you across spaces).
 */
const GROUPS: readonly { label: string; entries: readonly NavEntry[] }[] = [
  {
    label: "Espaço",
    entries: [
      {
        to: "/settings/space",
        label: "Geral",
        icon: IconAdjustmentsHorizontal,
      },
      { to: "/settings/members", label: "Membros", icon: IconUsers },
      {
        to: "/settings/roles",
        label: "Cargos",
        icon: IconShieldCheck,
        visible: (me) => can(me, "ac", "read"),
      },
    ],
  },
  {
    label: "Você",
    entries: [
      { to: "/settings/account", label: "Conta", icon: IconUser },
      {
        to: "/settings/invitations",
        label: "Convites",
        icon: IconMail,
        badge: "invitations",
      },
    ],
  },
]

function useEntries() {
  const me = useCurrentSpace().data?.me
  return GROUPS.map((group) => ({
    label: group.label,
    // Until permissions load, gated entries wait rather than flash in and out.
    entries: group.entries.filter((entry) =>
      entry.visible ? (me ? entry.visible(me) : false) : true
    ),
  }))
}

function Count({ value }: { value: number }) {
  if (value === 0) return null
  return (
    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1.5 font-mono text-[11px] font-medium text-background tabular-nums">
      {value}
      <span className="sr-only">
        {value === 1 ? " pendente" : " pendentes"}
      </span>
    </span>
  )
}

/**
 * Settings: a quiet aside on the leading edge (the place you are in is the
 * raised row), the page on the right. The aside never moves; only the page
 * fades when you switch sections. On a phone the aside becomes one row of
 * tabs that scrolls sideways, the next tab peeking past the edge.
 */
export function SettingsLayout() {
  const pathname = useLocation({ select: (location) => location.pathname })
  const groups = useEntries()
  const pending = useMyInvitations().data?.length ?? 0

  return (
    <div className="flex min-w-0 flex-1 flex-col md:flex-row">
      <aside
        aria-label="Configurações"
        className="shrink-0 border-b md:sticky md:top-14 md:h-[calc(100svh-3.5rem)] md:w-60 md:border-r md:border-b-0"
      >
        {/* Desktop: the way back first, then the grouped list. */}
        <nav className="hidden flex-col gap-6 px-3 py-6 md:flex">
          {/* The brand in the header also goes home, but not everyone reads
              a logo as a link: this says it in words. */}
          <Link
            to="/app"
            className="-mb-1 flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-[background-color,color] duration-150 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <IconArrowLeft aria-hidden className="size-4 shrink-0" />
            Voltar ao app
          </Link>
          {groups.map((group) => (
            <div key={group.label} className="flex flex-col gap-0.5">
              <p className="px-2.5 pb-1.5 text-xs text-muted-foreground">
                {group.label}
              </p>
              {group.entries.map((entry) => {
                const active = pathname === entry.to
                const Icon = entry.icon
                return (
                  <Link
                    key={entry.to}
                    to={entry.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-[background-color,color] duration-150 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                      active &&
                        "bg-card font-medium text-foreground shadow-xs ring-1 ring-border hover:bg-card"
                    )}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {entry.label}
                    {entry.badge === "invitations" ? (
                      <Count value={pending} />
                    ) : null}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>

        {/* Phone: one scrolling row of tabs. */}
        <nav className="flex [scrollbar-width:none] gap-1 overflow-x-auto px-3 py-2 md:hidden">
          <Link
            to="/app"
            aria-label="Voltar ao app"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <IconArrowLeft aria-hidden className="size-4" />
          </Link>
          {groups
            .flatMap((group) => group.entries)
            .map((entry) => {
              const active = pathname === entry.to
              return (
                <Link
                  key={entry.to}
                  to={entry.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active && "bg-muted font-medium text-foreground"
                  )}
                >
                  {entry.label}
                  {entry.badge === "invitations" ? (
                    <Count value={pending} />
                  ) : null}
                </Link>
              )
            })}
        </nav>
      </aside>

      <div
        key={pathname}
        // Every settings page gets the same column: 672px, centered in the
        // space beside the aside, 40px between its groups. Set here once so
        // the pages cannot drift apart.
        className="min-w-0 flex-1 animate-quiet-fade px-4 py-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] *:max-w-2xl *:gap-10 md:px-10 md:py-10"
      >
        <Outlet />
      </div>
    </div>
  )
}
