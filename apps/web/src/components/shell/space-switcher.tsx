import { Suspense, useEffect, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { IconSelector } from "@tabler/icons-react"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { Skeleton } from "@workspace/ui/components/skeleton"

import {
  LazyCreateSpaceDialog,
  preloadCreateSpaceDialog,
} from "@/components/shell/lazy-create-space-dialog"
import {
  LazySpaceSwitcherPanel,
  preloadSpaceSwitcherPanel,
} from "@/components/shell/lazy-space-switcher-panel"
import { useCommandIntent } from "@/components/search/search-provider"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { apiErrorMessage } from "@/lib/api"
import { whenIdle } from "@/lib/idle"
import { useCurrentSpace, useMySpaces } from "@/lib/spaces/queries"
import { useSetActiveSpace } from "@/lib/spaces/space-mutations"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import { toast } from "@/lib/toast"

/**
 * The space you are in, beside the brand, and the way to another one. The
 * trigger is just the space (logo and name) with a quiet chevron; the panel
 * searches, lists the spaces with a check on the current one, and keeps the
 * two space actions (create one, open its settings) in its footer.
 */
function preloadSwitcher() {
  preloadSpaceSwitcherPanel()
  preloadCreateSpaceDialog()
}

export function SpaceSwitcher() {
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  useCommandIntent("create-space", () => {
    preloadCreateSpaceDialog()
    setCreating(true)
  })
  // The dialog's code loads after first paint, and on intent below.
  useEffect(
    () =>
      whenIdle(() => {
        preloadSpaceSwitcherPanel()
        preloadCreateSpaceDialog()
      }),
    []
  )
  const navigate = useNavigate()
  const activeId = useActiveSpaceId()
  const current = useCurrentSpace()
  const spaces = useMySpaces()
  const setActive = useSetActiveSpace()

  const known = spaces.data?.find((space) => space.id === activeId)
  const name = current.data?.space.name ?? known?.name
  const logo = current.data ? current.data.space.logo : known?.logo
  // Only the owner holds a position of its own; everyone else is just a member.
  const role = current.data?.me.isOwner ? current.data.space.ownerLabel : null

  async function select(spaceId: string) {
    setOpen(false)
    if (spaceId === activeId) return

    try {
      await setActive.mutateAsync({ spaceId })
      await navigate({ to: "/calendar" })
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível trocar de espaço. Tente novamente."
        )
      )
    }
  }

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) preloadSwitcher()
          setOpen(next)
        }}
      >
        <PopoverTrigger
          onPointerEnter={preloadSwitcher}
          onFocus={preloadSwitcher}
          aria-label={
            name
              ? `Espaço atual: ${name}. Trocar de espaço`
              : "Trocar de espaço"
          }
          className="flex h-9 min-w-0 items-center gap-2 rounded-lg pr-1.5 pl-1.5 text-sm font-medium transition-[background-color] duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted max-sm:h-11"
        >
          {name ? (
            <SpaceLogo name={name} logo={logo} size="xs" />
          ) : (
            <Skeleton className="size-5 shrink-0 rounded-md" />
          )}
          {name ? (
            <span className="truncate">{name}</span>
          ) : (
            <Skeleton className="h-4 w-24" />
          )}
          <IconSelector
            aria-hidden
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={8}
          className="w-80 max-w-[calc(100vw-1.5rem)] gap-0 overflow-hidden rounded-xl p-0"
        >
          <Suspense fallback={null}>
            <LazySpaceSwitcherPanel
              spaces={spaces.data}
              activeId={activeId}
              role={role}
              onSelect={(spaceId) => void select(spaceId)}
              onCreate={() => {
                setOpen(false)
                setCreating(true)
              }}
              onSettings={() => {
                setOpen(false)
                void navigate({ to: "/settings/space" })
              }}
            />
          </Suspense>
        </PopoverContent>
      </Popover>
      <Suspense fallback={null}>
        <LazyCreateSpaceDialog open={creating} onOpenChange={setCreating} />
      </Suspense>
    </>
  )
}
