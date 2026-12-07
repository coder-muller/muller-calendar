import { useMemo, useRef, useState } from "react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"
import { Link } from "@tanstack/react-router"
import {
  IconFlag3,
  IconLock,
  IconPlus,
  IconSettings,
} from "@tabler/icons-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { cn } from "@workspace/ui/lib/utils"

import { ShortcutTooltip } from "@/components/calendar/toolbar/shortcut-tooltip"
import { rowVariants } from "@/components/settings/members/row-motion"
import { apiErrorMessage } from "@/lib/api"
import {
  useDeleteCalendar,
  useShowOnlyCalendar,
} from "@/lib/calendar/mutations"
import { useCalendars } from "@/lib/calendar/queries"
import type { Calendar } from "@/lib/calendar/types"
import { useCan } from "@/lib/spaces/queries"
import { toast } from "@/lib/toast"
import { EASE_OUT_STRONG } from "@/lib/motion"
import { useCommandIntent } from "@/components/search/search-provider"

import { CalendarCreateForm } from "./calendar-create-form"
import { CalendarGroup } from "./calendar-group"
import { CalendarRow } from "./calendar-row"
import { useCollapsedGroups } from "./use-collapsed-groups"

/** Why "Excluir" is off, in words: the menu shows this under the item. */
function deleteBlockFor(calendar: Calendar, sharedCount: number) {
  if (calendar.canDelete) return null
  if (calendar.visibility === "space" && sharedCount <= 1) {
    return "O espaço precisa ter pelo menos um calendário compartilhado."
  }
  return "Você não tem permissão para excluir este calendário."
}

/** Same height as a row, so the list does not jump when the data arrives. */
function ListSkeleton() {
  return (
    <div aria-hidden className="flex flex-col">
      {[62, 44, 54].map((width) => (
        <div key={width} className="flex h-11 items-center gap-2.5 pl-2">
          <Skeleton className="size-[18px] rounded-[5px]" />
          <Skeleton className="h-3.5 rounded" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  )
}

/**
 * "Calendários": a full-width "Novo calendário" button (its "+" turns into a
 * "×" while the form it opens in place is showing), then the calendars of the
 * space you can see in three folding groups: shared ones, "Só seus" and
 * "Feriados". Each header folds its group (remembered per browser), so a long
 * list can be tucked away. A row that arrives rises in; one that leaves fades
 * while the rest close the gap at once (see members/row-motion.ts for the
 * house timing). Double-clicking a row shows only that calendar; again, all.
 */
export function CalendarList() {
  const calendars = useCalendars()
  const canCreateShared = useCan("calendar", "create")
  const canManageSpace = useCan("organization", "update")
  const reduce = useReducedMotion() ?? false
  const variants = useMemo(() => rowVariants(reduce), [reduce])
  const deleteCalendar = useDeleteCalendar()
  const showOnly = useShowOnlyCalendar()
  const { isCollapsed, toggle } = useCollapsedGroups()

  const [creating, setCreating] = useState(false)
  useCommandIntent("new-calendar", () => setCreating(true))
  const [target, setTarget] = useState<Calendar | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // Ids already deleted by me: the row leaves now, before the refetch.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set())
  const addRef = useRef<HTMLButtonElement>(null)
  const confirmed = useRef(false)

  const all = (calendars.data ?? []).filter(
    (calendar) => !removing.has(calendar.id)
  )
  // The generated holidays calendar is shared too, but it is not one of the
  // space's own: it sits in a group of its own and never counts toward
  // "the last shared calendar".
  const visibleCount = all.filter((calendar) => !calendar.hidden).length
  const holidays = all.filter((calendar) => calendar.kind === "holidays")
  const shared = all.filter(
    (calendar) =>
      calendar.visibility === "space" && calendar.kind !== "holidays"
  )
  const mine = all.filter((calendar) => calendar.visibility === "private")

  function closeForm() {
    setCreating(false)
    requestAnimationFrame(() => addRef.current?.focus())
  }

  function ask(calendar: Calendar) {
    confirmed.current = false
    setTarget(calendar)
    setConfirmOpen(true)
  }

  async function confirmDelete() {
    if (!target) return
    const { id } = target
    confirmed.current = true
    setConfirmOpen(false)
    setRemoving((current) => new Set(current).add(id))
    // mutateAsync + finally: each delete cleans up its own id even when
    // several run through the same hook.
    try {
      await deleteCalendar.mutateAsync({ id })
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível excluir o calendário. Tente novamente."
        )
      )
    } finally {
      setRemoving((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
    }
  }

  function soloStateOf(calendar: Calendar) {
    if (all.length <= 1) return "none"
    return !calendar.hidden && visibleCount === 1 ? "solo" : "other"
  }

  function toggleSolo(calendar: Calendar, wasSolo: boolean) {
    showOnly.mutate({ onlyId: wasSolo ? null : calendar.id })
  }

  // Every row, in the order shown: a row added or removed in one group moves
  // the groups below it too, so all of them measure layout again together.
  const layoutKey = [...shared, ...mine, ...holidays]
    .map((calendar) => calendar.id)
    .join(",")

  function renderRows(items: Calendar[]) {
    return (
      <AnimatePresence initial={false} mode="popLayout" custom={false}>
        {items.map((calendar) => (
          <CalendarRow
            key={calendar.id}
            calendar={calendar}
            layoutKey={layoutKey}
            deleteBlock={deleteBlockFor(calendar, shared.length)}
            reduce={reduce}
            variants={variants}
            soloState={soloStateOf(calendar)}
            onDelete={ask}
            onToggleSolo={toggleSolo}
          />
        ))}
      </AnimatePresence>
    )
  }

  return (
    <section aria-label="Calendários" className="flex flex-col px-3 pb-4">
      <div className="sticky top-0 z-10 bg-sidebar pt-2 pb-1">
        <Button
          ref={addRef}
          type="button"
          variant="outline"
          aria-expanded={creating}
          aria-controls={creating ? "calendar-create-form" : undefined}
          onClick={() => (creating ? closeForm() : setCreating(true))}
          className={cn(
            "h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-sm text-muted-foreground shadow-none hover:text-foreground pointer-coarse:h-11",
            creating && "bg-muted text-foreground"
          )}
        >
          <IconPlus
            aria-hidden
            className={cn(
              "size-4 transition-transform duration-200 ease-[var(--ease-out-strong)] motion-reduce:transition-none",
              creating && "rotate-45"
            )}
          />
          Novo calendário
        </Button>
      </div>

      <AnimatePresence initial={false}>
        {creating ? (
          <m.div
            key="create"
            id="calendar-create-form"
            initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT_STRONG }}
            // The form's focus rings and shadow need room inside the clip.
            className="-mx-1 overflow-hidden px-1"
          >
            <div className="pt-1 pb-3">
              <CalendarCreateForm
                usedColors={(calendars.data ?? []).map(
                  (calendar) => calendar.color
                )}
                canCreateShared={canCreateShared}
                onClose={closeForm}
              />
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>

      {calendars.isPending ? <ListSkeleton /> : null}

      {calendars.isError && !calendars.data ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
        >
          Não foi possível carregar os calendários.
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void calendars.refetch()}
            className="h-9 rounded-lg"
          >
            Tentar de novo
          </Button>
        </div>
      ) : null}

      {calendars.data ? (
        <div className="flex animate-quiet-fade flex-col gap-1">
          {all.length === 0 ? (
            <p className="px-2 py-2 text-sm text-muted-foreground">
              Nenhum calendário ainda.
            </p>
          ) : null}

          {shared.length > 0 ? (
            <CalendarGroup
              label="Calendários"
              listLabel="Calendários do espaço"
              count={shared.length}
              collapsed={isCollapsed("shared")}
              reduce={reduce}
              onToggle={() => toggle("shared")}
            >
              {renderRows(shared)}
            </CalendarGroup>
          ) : null}

          {mine.length > 0 ? (
            <CalendarGroup
              label="Só seus"
              icon={<IconLock aria-hidden className="size-3" />}
              listLabel="Calendários só seus"
              count={mine.length}
              collapsed={isCollapsed("mine")}
              reduce={reduce}
              onToggle={() => toggle("mine")}
            >
              {renderRows(mine)}
            </CalendarGroup>
          ) : null}

          {holidays.length > 0 ? (
            <CalendarGroup
              label="Feriados"
              icon={<IconFlag3 aria-hidden className="size-3" />}
              listLabel="Calendário de feriados"
              count={holidays.length}
              collapsed={isCollapsed("holidays")}
              reduce={reduce}
              onToggle={() => toggle("holidays")}
              action={
                canManageSpace ? (
                  <ShortcutTooltip label="Configurar feriados" side="right">
                    <Button
                      variant="ghost"
                      aria-label="Configurar feriados"
                      nativeButton={false}
                      render={<Link to="/settings/space" hash="feriados" />}
                      className="size-9 rounded-lg px-0 text-muted-foreground hover:text-foreground md:size-7 pointer-coarse:size-11"
                    >
                      <IconSettings aria-hidden />
                    </Button>
                  </ShortcutTooltip>
                ) : null
              }
            >
              {renderRows(holidays)}
            </CalendarGroup>
          ) : null}
        </div>
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent
          finalFocus={() => {
            // The row is gone: land on "Novo calendário", which stays in view.
            if (confirmed.current) return addRef.current
            return true
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{target?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Os eventos deste calendário também serão excluídos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="lg" className="h-11 rounded-lg sm:h-10">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              size="lg"
              className="h-11 rounded-lg sm:h-10"
              onClick={() => void confirmDelete()}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
