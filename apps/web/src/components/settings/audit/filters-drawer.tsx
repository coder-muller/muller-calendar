import { useState, type ReactNode } from "react"
import { IconAdjustmentsHorizontal, IconCheck } from "@tabler/icons-react"
import { AUDIT_DOMAINS, type AuditDomain } from "api/audit-shared"

import { Button } from "@workspace/ui/components/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import { cn } from "@workspace/ui/lib/utils"

import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { DOMAIN_LABELS } from "@/lib/audit/copy"
import type { AuditSearch } from "@/lib/audit/search"
import type { SpaceMember } from "@/lib/spaces/types"

function Choice({
  selected,
  onSelect,
  children,
}: {
  selected: boolean
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      // A tap or a drag on a choice must never start the sheet's swipe.
      {...SWIPE_IGNORE}
      className={cn(
        "flex min-h-11 w-full touch-manipulation items-center gap-3 rounded-lg px-3 text-left text-sm outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted",
        selected && "bg-muted/60 font-medium"
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        {children}
      </span>
      <IconCheck
        aria-hidden
        className={cn("size-4 shrink-0", !selected && "invisible")}
      />
    </button>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-0.5 border-0 p-0">
      <legend className="px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground">
        {title}
      </legend>
      {children}
    </fieldset>
  )
}

/**
 * Phone only: the type and person filters live behind one button, in a
 * bottom sheet with 44px rows. A choice applies at once (the list behind
 * updates), and "Concluir" just closes.
 */
export function FiltersDrawer({
  search,
  members,
  count,
  onChange,
}: {
  search: AuditSearch
  members: readonly SpaceMember[]
  /** How many of the two filters are set. */
  count: number
  onChange: (patch: AuditSearch) => void
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="h-11 gap-2 rounded-lg px-3.5 sm:hidden"
      >
        <IconAdjustmentsHorizontal aria-hidden data-icon="inline-start" />
        Filtros
        {count > 0 ? (
          <span className="min-w-5 rounded-full bg-foreground px-1.5 text-center font-mono text-[11px] leading-5 text-background tabular-nums">
            {count}
            <span className="sr-only">
              {count === 1 ? " filtro ativo" : " filtros ativos"}
            </span>
          </span>
        ) : null}
      </Button>

      <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
        <DrawerContent className="bg-card data-[swipe-direction=down]:rounded-t-2xl">
          <DrawerHeader className="pt-1 text-left">
            <DrawerTitle className="text-base">Filtros</DrawerTitle>
            <DrawerDescription className="sr-only">
              Escolha o tipo de registro e a pessoa.
            </DrawerDescription>
          </DrawerHeader>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
            <Group title="Tipo">
              <Choice
                selected={search.domain === undefined}
                onSelect={() => onChange({ domain: undefined })}
              >
                Tudo
              </Choice>
              {AUDIT_DOMAINS.map((domain: AuditDomain) => (
                <Choice
                  key={domain}
                  selected={search.domain === domain}
                  onSelect={() => onChange({ domain })}
                >
                  {DOMAIN_LABELS[domain]}
                </Choice>
              ))}
            </Group>

            <Group title="Pessoa">
              <Choice
                selected={search.actor === undefined}
                onSelect={() => onChange({ actor: undefined })}
              >
                Qualquer pessoa
              </Choice>
              {members.map((member) => (
                <Choice
                  key={member.userId}
                  selected={search.actor === member.userId}
                  onSelect={() => onChange({ actor: member.userId })}
                >
                  <MemberAvatar
                    name={member.name}
                    image={member.image}
                    size="sm"
                    className="shrink-0"
                  />
                  <span className="min-w-0 truncate">{member.name}</span>
                  {member.isMe ? (
                    <span className="shrink-0 text-muted-foreground">
                      (você)
                    </span>
                  ) : null}
                </Choice>
              ))}
            </Group>
          </div>

          <DrawerFooter className="pt-2 pb-[max(env(safe-area-inset-bottom),1rem)]">
            <DrawerClose
              render={<Button type="button" className="h-11 rounded-lg" />}
            >
              Concluir
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </>
  )
}
