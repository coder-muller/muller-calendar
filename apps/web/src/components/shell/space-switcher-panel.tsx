import { IconPlus, IconSettings } from "@tabler/icons-react"

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@workspace/ui/components/command"

import { SpaceLogo } from "@/components/spaces/space-logo"

/** Shared look of the list rows: one height, one gap, logo then name. */
const ROW = "h-10 gap-2.5 rounded-lg px-2 text-sm max-md:min-h-11"

type SwitcherSpace = { id: string; name: string; logo?: string | null }

/**
 * What the space switcher's popover holds: the search, the spaces with a
 * check on the current one, and the two space actions. Its own chunk (the
 * command list brings its dialog and scroll-lock libraries), loaded after
 * first paint and when the trigger is approached.
 */
export function SpaceSwitcherPanel({
  spaces,
  activeId,
  role,
  onSelect,
  onCreate,
  onSettings,
}: {
  spaces: SwitcherSpace[] | undefined
  activeId: string | null
  role: string | null | undefined
  onSelect: (spaceId: string) => void
  onCreate: () => void
  onSettings: () => void
}) {
  return (
    <Command>
      <CommandInput placeholder="Buscar espaço" aria-label="Buscar espaço" />
      <CommandList className="max-h-[min(20rem,50svh)]">
        <CommandEmpty>Nenhum espaço com esse nome.</CommandEmpty>
        <CommandGroup heading="Seus espaços" className="p-1.5">
          {spaces?.map((space) => {
            const active = space.id === activeId
            return (
              <CommandItem
                key={space.id}
                // The id keeps two spaces with one name apart.
                value={`${space.name} ${space.id}`}
                aria-current={active ? "true" : undefined}
                data-checked={active}
                onSelect={() => onSelect(space.id)}
                className={ROW}
              >
                <SpaceLogo name={space.name} logo={space.logo} size="sm" />
                <span className="min-w-0 flex-1 truncate">{space.name}</span>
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
            onSelect={onCreate}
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
            onSelect={onSettings}
          >
            <span className="flex size-6 items-center justify-center text-muted-foreground">
              <IconSettings aria-hidden className="size-4" />
            </span>
            Configurações do espaço
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  )
}
