import { useEffect, useId, useRef, useState } from "react"
import type { ComponentProps, KeyboardEvent } from "react"
import { m } from "motion/react"
import {
  IconCheck,
  IconDots,
  IconPalette,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react"
import {
  CALENDAR_COLORS,
  CALENDAR_NAME_MAX,
  type CalendarColor,
} from "api/calendar-shared"

import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { cn } from "@workspace/ui/lib/utils"

import { LAYOUT_TRANSITION } from "@/components/settings/members/row-motion"
import { apiErrorMessage } from "@/lib/api"
import { calendarColorStyle } from "@/lib/calendar/colors"
import {
  useSetCalendarHidden,
  useUpdateCalendar,
} from "@/lib/calendar/mutations"
import type { Calendar } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

/**
 * One calendar: its checkbox in its own pastel (shows or hides it, at once),
 * its name (truncated, full name in the tooltip), and a menu that is quiet
 * until the row is hovered or focused (always there on a touch screen).
 *
 * Rename happens in place: the name becomes a field of the same height, so
 * nothing moves; Enter saves, Escape cancels, leaving the field saves. The
 * new name (and colour) show at once and are taken back with a toast if the
 * server refuses.
 */
export function CalendarRow({
  calendar,
  deleteBlock,
  reduce,
  variants,
  onDelete,
}: {
  calendar: Calendar
  /** Why this calendar cannot be deleted, or null when it can. */
  deleteBlock: string | null
  reduce: boolean
  variants: ComponentProps<typeof m.li>["variants"]
  onDelete: (calendar: Calendar) => void
}) {
  const setHidden = useSetCalendarHidden()
  const update = useUpdateCalendar()
  const blockId = useId()

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(calendar.name)
  const [shown, setShown] = useState<{
    name?: string
    color?: CalendarColor
  }>({})
  const inputRef = useRef<HTMLInputElement>(null)
  const rowRef = useRef<HTMLLIElement>(null)
  // One save per edit: Enter unmounts the field, and its blur must not save again.
  const finished = useRef(false)
  const renameRequested = useRef(false)

  const name = shown.name ?? calendar.name
  const color = shown.color ?? calendar.color
  const style = calendarColorStyle(color)
  const hasMenu = calendar.canEdit || calendar.canDelete

  useEffect(() => {
    if (!editing) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editing])

  function startRename() {
    renameRequested.current = true
    finished.current = false
    setDraft(name)
    setEditing(true)
  }

  function stopRename() {
    setEditing(false)
    requestAnimationFrame(() =>
      rowRef.current?.querySelector<HTMLElement>("[data-row-menu]")?.focus()
    )
  }

  function save() {
    if (finished.current) return
    finished.current = true
    const next = draft.trim()
    stopRename()
    if (next === "" || next === name) return

    setShown((current) => ({ ...current, name: next }))
    update.mutate(
      { id: calendar.id, name: next },
      {
        onError: (error) =>
          toast.error(
            apiErrorMessage(
              error,
              "Não foi possível renomear o calendário. Tente novamente."
            )
          ),
        onSettled: () =>
          setShown((current) => ({ ...current, name: undefined })),
      }
    )
  }

  function cancel() {
    finished.current = true
    stopRename()
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault()
      save()
    } else if (event.key === "Escape") {
      event.preventDefault()
      // The drawer on a phone would close too.
      event.stopPropagation()
      cancel()
    }
  }

  function pickColor(next: CalendarColor) {
    if (next === color) return
    setShown((current) => ({ ...current, color: next }))
    update.mutate(
      { id: calendar.id, color: next },
      {
        onError: (error) =>
          toast.error(
            apiErrorMessage(
              error,
              "Não foi possível mudar a cor. Tente novamente."
            )
          ),
        onSettled: () =>
          setShown((current) => ({ ...current, color: undefined })),
      }
    )
  }

  return (
    <m.li
      ref={rowRef}
      layout={reduce ? false : "position"}
      transition={LAYOUT_TRANSITION}
      variants={variants}
      initial="hidden"
      animate="show"
      exit="exit"
      className="group/row flex h-11 items-center rounded-lg pr-1 pl-2 transition-colors duration-150 hover:bg-muted/60 has-[[data-popup-open]]:bg-muted/60"
    >
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 self-stretch">
        <Checkbox
          checked={!calendar.hidden}
          aria-label={`Mostrar ${name}`}
          onCheckedChange={(checked) =>
            setHidden.mutate(
              { id: calendar.id, hidden: !checked },
              {
                onError: (error) =>
                  toast.error(
                    apiErrorMessage(
                      error,
                      "Não foi possível mostrar ou ocultar o calendário. Tente novamente."
                    )
                  ),
              }
            )
          }
          className={cn(
            "size-[18px] rounded-[5px] bg-transparent transition-[background-color,border-color,box-shadow] duration-150 dark:bg-transparent",
            style.accent,
            style.check
          )}
        />
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            maxLength={CALENDAR_NAME_MAX}
            aria-label="Nome do calendário"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onInputKeyDown}
            onBlur={save}
            className="h-8 min-w-0 flex-1 rounded-md bg-background px-1.5 text-sm ring-1 ring-ring/60 outline-none focus-visible:ring-2"
          />
        ) : (
          <span
            title={name}
            className={cn(
              "min-w-0 flex-1 truncate text-sm transition-opacity duration-150",
              calendar.hidden && "text-muted-foreground"
            )}
          >
            {name}
          </span>
        )}
      </label>

      {hasMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                data-row-menu
                variant="ghost"
                aria-label={`Opções de ${name}`}
                className="size-9 shrink-0 rounded-lg px-0 text-muted-foreground opacity-0 transition-[opacity,background-color,color,scale] duration-150 group-focus-within/row:opacity-100 group-hover/row:opacity-100 hover:text-foreground data-popup-open:opacity-100 md:size-7 pointer-coarse:opacity-100"
              />
            }
          >
            <IconDots aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-56"
            // Renaming puts focus in the field; the menu must not take it back.
            finalFocus={() => {
              if (renameRequested.current) {
                renameRequested.current = false
                return false
              }
              return true
            }}
          >
            {calendar.canEdit ? (
              <>
                <DropdownMenuItem onClick={startRename}>
                  <IconPencil aria-hidden />
                  Renomear
                </DropdownMenuItem>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <IconPalette aria-hidden />
                    Cor
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="grid grid-cols-4 gap-0.5 p-1.5">
                    {CALENDAR_COLORS.map((option) => {
                      const optionStyle = calendarColorStyle(option)
                      const current = option === color
                      return (
                        <DropdownMenuItem
                          key={option}
                          // Stays open: the swatch next to the name answers.
                          closeOnClick={false}
                          aria-label={`${optionStyle.label}${current ? " (atual)" : ""}`}
                          title={optionStyle.label}
                          onClick={() => pickColor(option)}
                          className="size-9 justify-center rounded-full p-0 md:size-8"
                        >
                          <span
                            className={cn(
                              "flex size-6 items-center justify-center rounded-full",
                              optionStyle.swatch
                            )}
                          >
                            {current ? (
                              <IconCheck
                                aria-hidden
                                className="size-3.5 text-[oklch(0.205_0_0)]"
                              />
                            ) : null}
                          </span>
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
              </>
            ) : null}
            <DropdownMenuItem
              variant="destructive"
              disabled={deleteBlock !== null}
              aria-describedby={deleteBlock ? blockId : undefined}
              onClick={() => onDelete(calendar)}
            >
              <IconTrash aria-hidden />
              Excluir
            </DropdownMenuItem>
            {deleteBlock ? (
              <p
                id={blockId}
                className="px-2 pt-0.5 pb-1.5 text-xs text-muted-foreground"
              >
                {deleteBlock}
              </p>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </m.li>
  )
}
