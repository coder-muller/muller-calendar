import { useId, useRef, useState, type ReactNode } from "react"
import { IconPlus, IconTrash, IconX } from "@tabler/icons-react"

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
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@workspace/ui/components/sheet"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { CalendarDot } from "@/components/calendar/calendar-dot"
import {
  DESKTOP_SHEET_BASE,
  LIGHT_VEIL,
  PHONE_DRAWER_BASE,
} from "@/components/sheet-styles"
import type { Calendar } from "@/lib/calendar/types"

import {
  fieldNames,
  parseTemplate,
  render,
  type Range,
  type Rendered,
  type Template,
} from "../model"
import {
  AuthoringField,
  markerProblem,
  type AuthoringHandle,
} from "./authoring-field"
import { ChipText, FieldChip, Marked } from "./parts"

const MAX_NAME = 80
const MAX_TITLE = 200
const MAX_DESCRIPTION = 2000

const DESKTOP_SHEET = cn(DESKTOP_SHEET_BASE, "data-[side=right]:sm:max-w-110")
const PHONE_DRAWER = cn(
  "[--drawer-content-height:92dvh] data-[swipe-axis=y]:[--drawer-content-max-height:92dvh]",
  PHONE_DRAWER_BASE
)
const ROUND_BUTTON =
  "absolute top-4 right-4 z-10 size-9 rounded-full text-muted-foreground hover:text-foreground pointer-coarse:size-11"

/** The shape of the members panel's shell: right sheet or bottom drawer. */
export function EditorShell({
  open,
  onOpenChange,
  onClosed,
  title,
  description,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onClosed: () => void
  title: string
  description: string
  children: ReactNode
}) {
  const live = useIsMobile()
  const [snapshot, setSnapshot] = useState({ open, mobile: live })
  if (snapshot.open !== open) {
    setSnapshot({ open, mobile: open ? live : snapshot.mobile })
  }

  const close = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Fechar"
      className={ROUND_BUTTON}
    />
  )

  if (snapshot.mobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        onOpenChangeComplete={(next) => {
          if (!next) onClosed()
        }}
        showSwipeHandle
      >
        <DrawerContent className={PHONE_DRAWER}>
          <DrawerClose render={close}>
            <IconX aria-hidden />
          </DrawerClose>
          <DrawerTitle className="sr-only">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">
            {description}
          </DrawerDescription>
          {children}
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed()
      }}
    >
      <SheetContent
        showCloseButton={false}
        overlayClassName={LIGHT_VEIL}
        className={DESKTOP_SHEET}
      >
        <SheetClose render={close}>
          <IconX aria-hidden />
        </SheetClose>
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">{description}</SheetDescription>
        {children}
      </SheetContent>
    </Sheet>
  )
}

function Label({
  htmlFor,
  children,
  aside,
}: {
  htmlFor?: string
  children: ReactNode
  aside?: ReactNode
}) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-2 px-0.5">
      <label
        htmlFor={htmlFor}
        className="text-xs font-medium text-muted-foreground"
      >
        {children}
      </label>
      {aside}
    </div>
  )
}

function ErrorLine({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="px-0.5 text-xs text-destructive">
      {children}
    </p>
  )
}

function InsertButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      className="text-muted-foreground pointer-coarse:h-9 pointer-coarse:px-2.5"
      // Keeps the caret where it is in the field.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <IconPlus aria-hidden />
      Inserir campo
    </Button>
  )
}

function CalendarSelect({
  id,
  calendars,
  value,
  onChange,
}: {
  id: string
  calendars: readonly Calendar[]
  value: string
  onChange: (id: string) => void
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") onChange(next)
      }}
    >
      <SelectTrigger
        id={id}
        aria-label="Calendário"
        className="h-11 w-full rounded-lg px-3 text-sm *:data-[slot=select-value]:gap-2"
        {...SWIPE_IGNORE}
      >
        <SelectValue placeholder="Escolha um calendário">
          {(current: string | null) => {
            const calendar = calendars.find((item) => item.id === current)
            if (!calendar) return "Escolha um calendário"
            return (
              <>
                <CalendarDot color={calendar.color} />
                <span className="truncate">{calendar.name}</span>
              </>
            )
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {calendars.map((calendar) => (
          <SelectItem
            key={calendar.id}
            value={calendar.id}
            className="pl-3.25 max-md:min-h-11"
          >
            <CalendarDot color={calendar.color} />
            <span className="truncate">{calendar.name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function FieldsSummary({ names }: { names: string[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>Campos</Label>
      {names.length === 0 ? (
        <p className="px-0.5 text-sm text-muted-foreground">
          Nenhum ainda. Escreva um nome entre chaves, como {"{Cliente}"}, no
          título ou na descrição.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Campos do modelo">
          {names.map((name) => (
            <li key={name} className="max-w-full min-w-0 text-sm">
              <FieldChip className="px-2 py-0.5">{name}</FieldChip>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The rendered description split into lines, each with its own spots. */
function previewLines(body: Rendered) {
  const lines: { text: string; ranges: Range[] }[] = []
  let start = 0
  for (const text of body.text.split("\n")) {
    const ranges: Range[] = []
    for (const range of body.ranges) {
      if (range.start < start || range.start > start + text.length) continue
      ranges.push({
        name: range.name,
        filled: range.filled,
        list: range.list,
        start: range.start - start,
        end: range.end - start,
      })
    }
    lines.push({ text, ranges })
    start += text.length + 1
  }
  return lines
}

/**
 * How the new event opens, nothing filled in: a list spot is its first item,
 * highlighted, with a hint that Enter makes the next one.
 */
function ListPreview({
  title,
  description,
}: {
  title: string
  description: string
}) {
  const titleText = render(parseTemplate(title), {})
  const body = render(parseTemplate(description, { lists: true }), {})
  const lines = previewLines(body)
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border bg-muted/30 px-4 py-3.5">
      <p
        className={cn(
          "font-display text-lg leading-snug font-medium tracking-tight [overflow-wrap:anywhere]",
          titleText.text === "" && "text-muted-foreground/60"
        )}
      >
        {titleText.text === "" ? "Sem título" : <Marked rendered={titleText} />}
      </p>
      {body.text !== "" ? (
        <div className="text-sm leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-muted-foreground">
          {lines.map((line, index) => (
            // oxlint-disable-next-line react/no-array-index-key
            <div key={index} className="min-h-6">
              <Marked rendered={line} />
              {line.ranges.some((range) => range.list) ? (
                <span className="ml-2 text-xs whitespace-nowrap text-muted-foreground/70">
                  Enter cria outro item
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function PreviewBlock({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>Prévia</Label>
      <ListPreview title={title} description={description} />
      <p className="px-0.5 text-xs text-muted-foreground">
        Assim o evento abre; cada campo marcado espera ser preenchido.
      </p>
    </div>
  )
}

/** The read-only look of a template, for people who cannot manage them. */
export function TemplatePeek({
  template,
  calendar,
  onClose,
}: {
  template: Template
  calendar: Calendar | undefined
  onClose: () => void
}) {
  const names = fieldNames(
    parseTemplate(template.title),
    parseTemplate(template.description)
  )
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-1 px-5 pt-5 pr-16 pb-4">
        <h2 className="font-display text-xl leading-tight font-medium tracking-tight [overflow-wrap:anywhere]">
          {template.name}
        </h2>
        {calendar ? (
          <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <CalendarDot color={calendar.color} />
            <span className="truncate">{calendar.name}</span>
          </p>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto border-t px-5 py-5">
        <div className="flex flex-col gap-1.5">
          <Label>Título do evento</Label>
          <p className="px-0.5 text-sm leading-6 [overflow-wrap:anywhere]">
            <ChipText text={template.title} />
          </p>
        </div>
        {template.description ? (
          <div className="flex flex-col gap-1.5">
            <Label>Descrição</Label>
            <p className="line-clamp-10 px-0.5 text-sm leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-muted-foreground">
              <ChipText text={template.description} />
            </p>
          </div>
        ) : null}
        <FieldsSummary names={names} />
        <PreviewBlock
          title={template.title}
          description={template.description}
        />
      </div>
      <div className="flex justify-end border-t px-5 py-3">
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-lg sm:h-10"
          onClick={onClose}
        >
          Fechar
        </Button>
      </div>
    </div>
  )
}

export type Draft = Pick<
  Template,
  "name" | "title" | "description" | "calendarId"
>

/** Create or edit one template. Everything lives in this component's state. */
export function TemplateEditor({
  template,
  calendars,
  defaultCalendarId,
  onSave,
  onDelete,
  onCancel,
}: {
  /** `null` while creating. */
  template: Template | null
  calendars: readonly Calendar[]
  defaultCalendarId: string
  onSave: (draft: Draft) => void
  onDelete: () => void
  onCancel: () => void
}) {
  const uid = useId()
  const nameId = `${uid}-name`
  const calendarId = `${uid}-calendar`
  const titleId = `${uid}-title`
  const descriptionId = `${uid}-description`
  const titleHelp = `${titleId}-help`
  const descriptionHelp = `${descriptionId}-help`
  const nameHelp = `${nameId}-help`

  const titleField = useRef<AuthoringHandle>(null)
  const descriptionField = useRef<AuthoringHandle>(null)
  const [name, setName] = useState(template?.name ?? "")
  const [calendar, setCalendar] = useState(
    template?.calendarId ?? defaultCalendarId
  )
  const [title, setTitle] = useState(template?.title ?? "")
  const [description, setDescription] = useState(template?.description ?? "")
  const [submitted, setSubmitted] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const trimmedName = name.trim()
  const nameError =
    trimmedName === ""
      ? "Dê um nome ao modelo."
      : trimmedName.length > MAX_NAME
        ? `Use até ${MAX_NAME} caracteres (${trimmedName.length}).`
        : null
  const titleBrace = markerProblem(title)
  const titleError =
    title.trim() === ""
      ? "O título do evento é obrigatório."
      : title.length > MAX_TITLE
        ? `Use até ${MAX_TITLE} caracteres (${title.length}).`
        : null
  const descriptionBrace = markerProblem(description)
  const valid = !nameError && !titleError && !titleBrace && !descriptionBrace

  const names = fieldNames(parseTemplate(title), parseTemplate(description))

  function save() {
    setSubmitted(true)
    if (!valid) return
    onSave({
      name: trimmedName,
      title: title.trim(),
      description: description.trim(),
      calendarId: calendar,
    })
  }

  // "Required" errors wait for the first save; a brace left open warns live.
  const shownNameError =
    submitted || trimmedName.length > MAX_NAME ? nameError : null
  const shownTitleError =
    titleBrace ?? (submitted || title.length > MAX_TITLE ? titleError : null)

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- ⌘↵ saves from anywhere in the form
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          save()
        }
      }}
    >
      <div className="flex flex-col gap-1 px-5 pt-5 pr-16 pb-4">
        <input
          id={nameId}
          type="text"
          value={name}
          placeholder="Nome do modelo"
          aria-label="Nome do modelo"
          aria-invalid={shownNameError ? true : undefined}
          aria-describedby={shownNameError ? nameHelp : undefined}
          autoComplete="off"
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={template === null}
          onChange={(event) => setName(event.target.value)}
          className="w-full min-w-0 truncate bg-transparent font-display text-xl leading-tight font-medium tracking-tight outline-none placeholder:text-muted-foreground/60"
        />
        {shownNameError ? (
          <ErrorLine id={nameHelp}>{shownNameError}</ErrorLine>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto border-t px-5 py-5">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={calendarId}>Calendário</Label>
          <CalendarSelect
            id={calendarId}
            calendars={calendars}
            value={calendar}
            onChange={setCalendar}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={titleId}
            aside={
              <InsertButton onClick={() => titleField.current?.insert()} />
            }
          >
            Título do evento
          </Label>
          <AuthoringField
            ref={titleField}
            id={titleId}
            value={title}
            onChange={setTitle}
            label="Título do evento"
            placeholder="Audiência — {Cliente}"
            invalid={Boolean(shownTitleError)}
            describedBy={shownTitleError ? titleHelp : undefined}
          />
          {shownTitleError ? (
            <ErrorLine id={titleHelp}>{shownTitleError}</ErrorLine>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={descriptionId}
            aside={
              <InsertButton
                onClick={() => descriptionField.current?.insert()}
              />
            }
          >
            Descrição
          </Label>
          <AuthoringField
            ref={descriptionField}
            id={descriptionId}
            multiline
            value={description}
            onChange={setDescription}
            label="Descrição"
            placeholder={"Processo nº {Nº do processo}\nVara: {Vara}"}
            maxLength={MAX_DESCRIPTION}
            invalid={Boolean(descriptionBrace)}
            describedBy={descriptionBrace ? descriptionHelp : undefined}
          />
          {descriptionBrace ? (
            <ErrorLine id={descriptionHelp}>{descriptionBrace}</ErrorLine>
          ) : null}
        </div>

        <FieldsSummary names={names} />
        <PreviewBlock title={title} description={description} />
      </div>

      <div className="flex items-center gap-2 border-t px-5 py-3">
        {template ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setConfirming(true)}
            className="h-11 text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-10"
          >
            <IconTrash aria-hidden />
            Excluir modelo
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            className="h-11 rounded-lg sm:h-10"
            onClick={onCancel}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            className="h-11 rounded-lg sm:h-10"
            onClick={save}
          >
            Salvar
            <kbd className="font-sans text-xs opacity-60 max-md:hidden">⌘↵</kbd>
          </Button>
        </div>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="[overflow-wrap:anywhere]">
              Excluir “{template?.name}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Eventos já criados não mudam.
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
              onClick={() => {
                setConfirming(false)
                onDelete()
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
