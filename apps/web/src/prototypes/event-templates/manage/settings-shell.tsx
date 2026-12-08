import { useState, type ComponentType, type ReactNode } from "react"
import {
  IconAdjustmentsHorizontal,
  IconArrowLeft,
  IconFileImport,
  IconFileText,
  IconHistory,
  IconMail,
  IconMenu2,
  IconUser,
  IconUsers,
} from "@tabler/icons-react"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@workspace/ui/components/sheet"
import { cn } from "@workspace/ui/lib/utils"

/**
 * A mock of the settings layout (settings-layout.tsx): the same two groups,
 * the same 40px rows, the page in a 672px column. Only "Modelos" is live;
 * the other entries are inert. On a phone the nav collapses into the section
 * bar, which opens it in a drawer.
 */

type Entry = {
  key: string
  label: string
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>
}

const GROUPS: readonly { label: string; entries: readonly Entry[] }[] = [
  {
    label: "Espaço",
    entries: [
      { key: "space", label: "Geral", icon: IconAdjustmentsHorizontal },
      { key: "members", label: "Membros", icon: IconUsers },
      { key: "templates", label: "Modelos", icon: IconFileText },
      { key: "import", label: "Importar", icon: IconFileImport },
      { key: "audit", label: "Auditoria", icon: IconHistory },
    ],
  },
  {
    label: "Você",
    entries: [
      { key: "account", label: "Conta", icon: IconUser },
      { key: "invitations", label: "Convites", icon: IconMail },
    ],
  },
]

const ACTIVE = "templates"

const ITEM =
  "flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-4 [&_svg]:shrink-0"

function Nav({ onPick }: { onPick?: () => void }) {
  return (
    <nav aria-label="Configurações" className="flex flex-col gap-2 py-4">
      <div className="px-2">
        <button
          type="button"
          onClick={onPick}
          className={cn(ITEM, "text-muted-foreground hover:bg-muted/60")}
        >
          <IconArrowLeft aria-hidden />
          Voltar ao app
        </button>
      </div>
      {GROUPS.map((group) => (
        <div key={group.label} className="flex flex-col gap-0.5 px-2">
          <p className="h-8 px-2.5 text-xs leading-8 font-medium text-muted-foreground">
            {group.label}
          </p>
          {group.entries.map((entry) => {
            const active = entry.key === ACTIVE
            const Icon = entry.icon
            return (
              <button
                key={entry.key}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={onPick}
                className={cn(
                  ITEM,
                  active
                    ? "bg-muted font-medium text-foreground"
                    : "text-foreground/80 hover:bg-muted/60"
                )}
              >
                <Icon aria-hidden />
                <span>{entry.label}</span>
                {entry.key === ACTIVE ? (
                  <span className="ml-auto rounded-full bg-foreground px-1.5 font-mono text-[10px] leading-4 text-background">
                    novo
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

export function SettingsShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false)
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center border-b px-4 md:px-5">
        <span className="font-display text-base font-semibold tracking-tight">
          Agora
        </span>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-60 shrink-0 border-r bg-sidebar md:block">
          <Nav />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="border-b px-2 py-1.5 md:hidden">
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              aria-label="Seções das configurações. Atual: Modelos"
              className="flex h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
            >
              <IconMenu2 aria-hidden className="size-4 text-muted-foreground" />
              Modelos
            </button>
          </div>
          <div className="min-w-0 flex-1 px-4 py-6 pb-28 *:max-w-2xl *:gap-10 md:px-10 md:py-10">
            {children}
          </div>
        </div>
      </div>

      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" className="w-60 gap-0 p-0 sm:max-w-60">
          <SheetTitle className="sr-only">Configurações</SheetTitle>
          <SheetDescription className="sr-only">
            Seções das configurações.
          </SheetDescription>
          <Nav onPick={() => setNavOpen(false)} />
        </SheetContent>
      </Sheet>
    </div>
  )
}
