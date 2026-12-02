import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { IconPlus, IconSelector } from "@tabler/icons-react"
import { toast } from "@/lib/toast"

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
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@workspace/ui/components/sidebar"

import { CreateSpaceDialog } from "@/components/shell/create-space-dialog"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { apiErrorMessage } from "@/lib/api"
import { useCurrentSpace, useMySpaces } from "@/lib/spaces/queries"
import { useSetActiveSpace } from "@/lib/spaces/space-mutations"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/**
 * The top of the sidebar: the active space, and a searchable list of my
 * spaces to switch to. Switching goes to the space's home; the content area
 * crossfades once (see AppShell), nothing else animates.
 */
export function SpaceSwitcher() {
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const { isMobile, setOpenMobile, state } = useSidebar()
  const navigate = useNavigate()
  const activeId = useActiveSpaceId()
  const current = useCurrentSpace()
  const spaces = useMySpaces()
  const setActive = useSetActiveSpace()

  const known = spaces.data?.find((space) => space.id === activeId)
  const name = current.data?.space.name ?? known?.name
  const logo = current.data?.space.logo ?? known?.logo

  async function select(spaceId: string) {
    setOpen(false)
    if (spaceId === activeId) return

    try {
      await setActive.mutateAsync({ spaceId })
      await navigate({ to: "/app" })
      setOpenMobile(false)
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
    <SidebarMenu>
      <SidebarMenuItem>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <SidebarMenuButton
                size="lg"
                tooltip={name ?? "Espaços"}
                className="max-md:h-14"
                aria-label={
                  name
                    ? `Espaço atual: ${name}. Trocar de espaço`
                    : "Trocar de espaço"
                }
              />
            }
          >
            {name ? (
              <SpaceLogo name={name} logo={logo} size="md" />
            ) : (
              <Skeleton className="size-8 shrink-0 rounded-lg" />
            )}
            <span className="grid min-w-0 flex-1 text-left leading-tight">
              {name ? (
                <>
                  <span className="truncate font-medium">{name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {current.data?.me.roleLabel ?? " "}
                  </span>
                </>
              ) : (
                <Skeleton className="h-4 w-24" />
              )}
            </span>
            <IconSelector
              aria-hidden
              className="ml-auto text-muted-foreground"
            />
          </PopoverTrigger>
          <PopoverContent
            align="start"
            side={!isMobile && state === "collapsed" ? "right" : "bottom"}
            sideOffset={6}
            className="w-72 max-w-[calc(100vw-1.5rem)] gap-0 p-0"
          >
            <Command>
              <CommandInput
                placeholder="Buscar espaço"
                aria-label="Buscar espaço"
              />
              <CommandList>
                <CommandEmpty>Nenhum espaço encontrado.</CommandEmpty>
                <CommandGroup heading="Seus espaços">
                  {spaces.data?.map((space) => (
                    <CommandItem
                      key={space.id}
                      // The id keeps two spaces with one name apart.
                      value={`${space.name} ${space.id}`}
                      data-checked={space.id === activeId}
                      aria-current={space.id === activeId ? "true" : undefined}
                      onSelect={() => void select(space.id)}
                      className="max-md:min-h-11"
                    >
                      <SpaceLogo
                        name={space.name}
                        logo={space.logo}
                        size="sm"
                      />
                      <span className="truncate">{space.name}</span>
                      {space.id === activeId ? (
                        <span className="sr-only">(atual)</span>
                      ) : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
                <CommandGroup forceMount>
                  <CommandItem
                    forceMount
                    value="criar espaço novo"
                    onSelect={() => {
                      setOpen(false)
                      setCreating(true)
                    }}
                    className="max-md:min-h-11"
                  >
                    <span className="flex size-6 items-center justify-center rounded-lg border border-dashed">
                      <IconPlus aria-hidden className="size-3.5" />
                    </span>
                    Criar espaço
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </SidebarMenuItem>
      <CreateSpaceDialog open={creating} onOpenChange={setCreating} />
    </SidebarMenu>
  )
}
