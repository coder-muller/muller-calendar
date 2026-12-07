import { useEffect, useId, useRef, useState } from "react"
import type { ComponentProps, KeyboardEvent, MouseEvent } from "react"
import { m } from "motion/react"
import {
  IconCheck,
  IconDots,
  IconEye,
  IconFocus2,
  IconPalette,
  IconPencil,
  IconStack2,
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

import { ShortcutTooltip } from "@/components/calendar/toolbar/shortcut-tooltip"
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
 * Double-clicking the row (or "Mostrar só este" in the menu) shows only this
 * calendar; doing it again on the only visible one shows them all.
 *
 * Rename happens in place: the name becomes a field of the same height, so
 * nothing moves; Enter saves, Escape cancels, leaving the field saves. The
 * new name (and colour) show at once and are taken back with a toast if the
 * server refuses.
 */
export function CalendarRow({
  calendar,
  layoutKey,
  deleteBlock,
  reduce,
  variants,
  soloState,
  onDelete,
  onToggleSolo,
}: {
  calendar: Calendar
  /**
   * The ids of the rows in this group, in order. Layout is only measured when
   * it changes, so a shift above the list (the mini month, a refetch) never
   * slides the rows in from a stale position.
   */
  layoutKey: string
  /** Why this calendar cannot be deleted, or null when it can. */
  deleteBlock: string | null
  reduce: boolean
  variants: ComponentProps<typeof m.li>["variants"]
  /** "none": the only calendar, nothing to toggle. "solo": the only one shown. */
  soloState: "solo" | "other" | "none"
  onDelete: (calendar: Calendar) => void
  /** `wasSolo`: it was the only one shown, so the toggle shows them all. */
  onToggleSolo: (calendar: Calendar, wasSolo: boolean) => void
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
  // The solo state before the double-click's first click toggled the box.
  const soloAtPress = useRef(soloState)

  const name = shown.name ?? calendar.name
  const color = shown.color ?? calendar.color
  const style = calendarColorStyle(color)
  const canManage = calendar.canEdit || calendar.canDelete
  const hasMenu = canManage || soloState !== "none"
  // Shared with me as "Só vê" (the holidays calendar is always so: no mark).
  const viewOnly =
    calendar.visibility === "space" &&
    calendar.kind !== "holidays" &&
    calendar.access === "read"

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

  async function save() {
    if (finished.current) return
    finished.current = true
    const next = draft.trim()
    stopRename()
    if (next === "" || next === name) return

    setShown((current) => ({ ...current, name: next }))
    // mutateAsync + finally: per-call callbacks of `mutate` are dropped when
    // the same hook mutates again (a colour pick during the rename).
    try {
      await update.mutateAsync({ id: calendar.id, name: next })
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível renomear o calendário. Tente novamente."
        )
      )
    } finally {
      setShown((current) =>
        current.name === next ? { ...current, name: undefined } : current
      )
    }
  }

  function cancel() {
    finished.current = true
    stopRename()
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault()
      void save()
    } else if (event.key === "Escape") {
      event.preventDefault()
      // The drawer on a phone would close too.
      event.stopPropagation()
      cancel()
    }
  }

  async function pickColor(next: CalendarColor) {
    if (next === color) return
    setShown((current) => ({ ...current, color: next }))
    try {
      await update.mutateAsync({ id: calendar.id, color: next })
    } catch (error) {
      toast.error(
        apiErrorMessage(error, "Não foi possível mudar a cor. Tente novamente.")
      )
    } finally {
      setShown((current) =>
        current.color === next ? { ...current, color: undefined } : current
      )
    }
  }

  // The first click of a double-click already toggled the checkbox (the solo
  // overrides it); the second must not undo it, and must not select the name.
  function onLabelClickCapture(event: MouseEvent) {
    // With nothing to toggle, both clicks count, as on any checkbox.
    if (editing || event.detail < 2 || soloAtPress.current === "none") return
    event.preventDefault()
    event.stopPropagation()
  }

  function onLabelMouseDown(event: MouseEvent) {
    if (event.detail <= 1) soloAtPress.current = soloState
    else if (!editing) event.preventDefault()
  }

  function onLabelDoubleClick() {
    if (editing || soloAtPress.current === "none") return
    onToggleSolo(calendar, soloAtPress.current === "solo")
  }

  return (
    <m.li
      ref={rowRef}
      layout={reduce ? false : "position"}
      layoutDependency={layoutKey}
      transition={LAYOUT_TRANSITION}
      variants={variants}
      initial="hidden"
      animate="show"
      exit="exit"
      className="group/row flex h-11 items-center rounded-lg pr-1 pl-2 transition-colors duration-150 hover:bg-muted/60 has-[[data-popup-open]]:bg-muted/60"
    >
      {/* Pointer shortcut only: the menu item is the keyboard path. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <label
        onClickCapture={onLabelClickCapture}
        onMouseDown={onLabelMouseDown}
        onDoubleClick={onLabelDoubleClick}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 self-stretch"
      >
        <Checkbox
          checked={!calendar.hidden}
          aria-label={`Mostrar ${name}`}
          onCheckedChange={(checked) =>
            // Rollback and the error toast live in the hook.
            setHidden.mutate({ id: calendar.id, hidden: !checked })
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
            onBlur={() => void save()}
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

      {viewOnly ? (
        <ShortcutTooltip label="Só visualização" side="right">
          <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
            <IconEye aria-hidden className="size-3.5" />
            <span className="sr-only">Só visualização</span>
          </span>
        </ShortcutTooltip>
      ) : null}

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
            {soloState !== "none" ? (
              <>
                <DropdownMenuItem
                  onClick={() => onToggleSolo(calendar, soloState === "solo")}
                >
                  {soloState === "solo" ? (
                    <IconStack2 aria-hidden />
                  ) : (
                    <IconFocus2 aria-hidden />
                  )}
                  {soloState === "solo" ? "Mostrar todos" : "Mostrar só este"}
                </DropdownMenuItem>
                {canManage ? <DropdownMenuSeparator /> : null}
              </>
            ) : null}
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
                          onClick={() => void pickColor(option)}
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
            {canManage ? (
              <>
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
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </m.li>
  )
}
