import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@workspace/ui/components/command"
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@workspace/ui/components/drawer"

import { TemplateDot } from "@/components/calendar/event-sheet/template-dot"
import { useCoarsePointer } from "@/components/calendar/event-sheet/use-coarse-pointer"
import { matchCommand } from "@/components/search/command-match"
import { matchTemplates } from "@/lib/templates/suggest"
import type { Calendar } from "@/lib/calendar/types"
import type { Template } from "@/lib/templates/types"

/**
 * The phone's template drawer: a search field and every template, most used
 * first. Its own chunk (search list and drawer), so the event form of a
 * desktop never downloads it. Inputs are 16px so the page does not zoom.
 */
export function TemplateDrawer({
  open,
  onOpenChange,
  templates,
  calendars,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  templates: readonly Template[]
  calendars: readonly Calendar[]
  onApply: (template: Template) => void
}) {
  // A finger opens the list to look at it: the keyboard waits for a tap on search.
  const coarse = useCoarsePointer()
  // Already in usage order; cmdk keeps it while the search is empty.
  const rows = matchTemplates(templates, calendars, "")

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent
        finalFocus={false}
        initialFocus={coarse ? false : undefined}
        className="duration-250 [--drawer-content-height:min(26rem,70dvh)] data-[swipe-axis=y]:[--drawer-content-max-height:70dvh]"
      >
        <DrawerTitle className="sr-only">Modelos</DrawerTitle>
        <Command
          loop
          className="rounded-xl p-1"
          filter={(value, search, keywords) =>
            matchCommand(search, keywords?.[0] ?? value, keywords?.slice(1))
              ?.score ?? 0
          }
        >
          <CommandInput
            placeholder="Buscar modelo"
            aria-label="Buscar modelo"
            className="text-base md:text-sm"
          />
          <CommandList className="mt-1 max-h-72" data-base-ui-swipe-ignore="">
            <CommandEmpty>Nenhum modelo encontrado</CommandEmpty>
            {rows.map(({ template, calendar }) => (
              <CommandItem
                key={template.id}
                value={template.id}
                keywords={[template.name, calendar?.name ?? ""]}
                onSelect={() => {
                  onOpenChange(false)
                  onApply(template)
                }}
                className="min-h-11 gap-2"
              >
                <TemplateDot calendar={calendar} />
                <span className="min-w-0 flex-1 truncate">{template.name}</span>
                {calendar ? (
                  <span className="max-w-[40%] truncate text-xs text-muted-foreground">
                    {calendar.name}
                  </span>
                ) : null}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </DrawerContent>
    </Drawer>
  )
}
