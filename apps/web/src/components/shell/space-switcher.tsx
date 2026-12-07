import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { IconPlus, IconSelector, IconSettings } from "@tabler/icons-react"

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@workspace/ui/components/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { Skeleton } from "@workspace/ui/components/skeleton"

import { CreateSpaceDialog } from "@/components/shell/create-space-dialog"
import { useCommandIntent } from "@/components/search/search-provider"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { apiErrorMessage } from "@/lib/api"
import { useCurrentSpace, useMySpaces } from "@/lib/spaces/queries"
import { useSetActiveSpace } from "@/lib/spaces/space-mutations"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import { toast } from "@/lib/toast"

/** Shared look of the list rows: one height, one gap, logo then name. */
const ROW = "h-10 gap-2.5 rounded-lg px-2 text-sm max-md:min-h-11"

/**
 * The space you are in, beside the brand, and the way to another one. The
 * trigger is just the space (logo and name) with a quiet chevron; the panel
 * searches, lists the spaces with a check on the current one, and keeps the
 * two space actions (create one, open its settings) in its footer.
 */
export function SpaceSwitcher() {
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  useCommandIntent("create-space", () => setCreating(true))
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
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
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
          <Command>
            <CommandInput
              placeholder="Buscar espaço"
              aria-label="Buscar espaço"
            />
            <CommandList className="max-h-[min(20rem,50svh)]">
              <CommandEmpty>Nenhum espaço com esse nome.</CommandEmpty>
              <CommandGroup heading="Seus espaços" className="p-1.5">
                {spaces.data?.map((space) => {
                  const active = space.id === activeId
                  return (
                    <CommandItem
                      key={space.id}
                      // The id keeps two spaces with one name apart.
                      value={`${space.name} ${space.id}`}
                      aria-current={active ? "true" : undefined}
                      data-checked={active}
                      onSelect={() => void select(space.id)}
                      className={ROW}
                    >
                      <SpaceLogo
                        name={space.name}
                        logo={space.logo}
                        size="sm"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {space.name}
                      </span>
                      {/* The item's own check (on the trailing edge) marks
                          the active space; the owner label sits just before it. */}
                      {active ? (
                        <>
                          {role ? (
                            <span className="text-xs text-muted-foreground">
                              {role}
                            </span>
                          ) : null}
                          <span className="sr-only">(atual)</span>
                        </>
                      ) : null}
                    </CommandItem>
                  )
                })}
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup forceMount className="p-1.5">
                <CommandItem
                  forceMount
                  value="criar espaço novo"
                  onSelect={() => {
                    setOpen(false)
                    setCreating(true)
                  }}
                  className={ROW}
                >
                  <span className="flex size-6 items-center justify-center text-muted-foreground">
                    <IconPlus aria-hidden className="size-4" />
                  </span>
                  Criar espaço
                </CommandItem>
                <CommandItem
                  forceMount
                  value="configurações do espaço"
                  className={ROW}
                  onSelect={() => {
                    setOpen(false)
                    void navigate({ to: "/settings/space" })
                  }}
                >
                  <span className="flex size-6 items-center justify-center text-muted-foreground">
                    <IconSettings aria-hidden className="size-4" />
                  </span>
                  Configurações do espaço
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <CreateSpaceDialog open={creating} onOpenChange={setCreating} />
    </>
  )
}
