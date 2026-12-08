import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { flushSync } from "react-dom"
import { zodResolver } from "@hookform/resolvers/zod"
import { IconPlus, IconTrash } from "@tabler/icons-react"
import type { CalendarColor } from "api/calendar-shared"
import {
  MAXIMUM_TEMPLATES,
  TEMPLATE_DESCRIPTION_MAX,
  TEMPLATE_NAME_MAX,
  TEMPLATE_TITLE_MAX,
} from "api/templates-shared"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"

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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"

import { SubmitButton } from "@/components/auth/submit-button"
import { CalendarDot } from "@/components/calendar/calendar-dot"
import { KbdHint } from "@/components/calendar/event-sheet/kbd-hint"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { apiErrorMessage, isApiError } from "@/lib/api"
import { templateFieldNames } from "@/lib/templates/fields"
import { useCreateTemplate, useUpdateTemplate } from "@/lib/templates/mutations"
import type { Template } from "@/lib/templates/types"
import { toast } from "@/lib/toast"

import {
  AuthoringField,
  unclosedBrace,
  type AuthoringHandle,
} from "./authoring-field"
import {
  ChipText,
  FieldChip,
  NoCalendarDot,
  TEMPLATE_NAME_ID,
  TemplatePreview,
  summarize,
  type TemplateSummary,
} from "./parts"
import { TemplatesHelpButton } from "./templates-help-button"

export { SidePanelShell as TemplateShell } from "@/components/settings/side-panel-shell"

/** What the calendar select offers: a calendar, or none of them. */
export type CalendarOption = {
  id: string
  name: string
  /** `null` for one the viewer cannot see: a neutral dot. */
  color: CalendarColor | null
}

function OptionDot({ color }: { color: CalendarColor | null }) {
  return color ? <CalendarDot color={color} /> : <NoCalendarDot />
}

const NONE = "none"
/** The name counter shows up when the limit is near. */
const NAME_COUNT_FROM = 70
const UNCLOSED_MESSAGE = "Campo sem fechar: feche com }"

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Dê um nome ao modelo.")
    .max(TEMPLATE_NAME_MAX, `Use até ${TEMPLATE_NAME_MAX} caracteres.`),
  calendarId: z.string(),
  title: z
    .string()
    .trim()
    .min(1, "O título do evento é obrigatório.")
    .max(TEMPLATE_TITLE_MAX, `Use até ${TEMPLATE_TITLE_MAX} caracteres.`)
    .refine((value) => !unclosedBrace(value), UNCLOSED_MESSAGE),
  description: z
    .string()
    .trim()
    .max(
      TEMPLATE_DESCRIPTION_MAX,
      `Use até ${TEMPLATE_DESCRIPTION_MAX} caracteres.`
    )
    .refine((value) => !unclosedBrace(value), UNCLOSED_MESSAGE),
})

type Input = z.input<typeof schema>
type Output = z.output<typeof schema>

function Label({
  htmlFor,
  id,
  children,
  help,
  aside,
}: {
  /** The control it names. Without one the text is not a `<label>`. */
  htmlFor?: string
  /** Names a group through `aria-labelledby` (for text without a control). */
  id?: string
  children: ReactNode
  /** A small control right after the label text. */
  help?: ReactNode
  aside?: ReactNode
}) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-2 px-0.5">
      <div className="flex min-w-0 items-center gap-1">
        {htmlFor ? (
          <label
            htmlFor={htmlFor}
            className="text-xs font-medium text-muted-foreground"
          >
            {children}
          </label>
        ) : (
          <span id={id} className="text-xs font-medium text-muted-foreground">
            {children}
          </span>
        )}
        {help}
      </div>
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
  loading,
  invalid,
  describedBy,
  onChange,
}: {
  id: string
  calendars: readonly CalendarOption[]
  value: string
  /** Calendars still arriving: a calendar not found yet shows no label. */
  loading: boolean
  invalid: boolean
  describedBy: string | undefined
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
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        className="h-11 w-full rounded-lg px-3 text-sm *:data-[slot=select-value]:gap-2"
        {...SWIPE_IGNORE}
      >
        <SelectValue>
          {(current: string | null) => {
            const calendar = calendars.find((item) => item.id === current)
            if (!calendar) {
              if (loading && current !== NONE) return null
              return (
                <span className="truncate text-muted-foreground">
                  Nenhum (usa o calendário padrão)
                </span>
              )
            }
            return (
              <>
                <OptionDot color={calendar.color} />
                <span className="truncate">{calendar.name}</span>
              </>
            )
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        <SelectItem value={NONE} className="pl-3.25 max-md:min-h-11">
          <span aria-hidden className="size-2.5 shrink-0" />
          <span className="truncate">Nenhum (usa o calendário padrão)</span>
        </SelectItem>
        {calendars.map((calendar) => (
          <SelectItem
            key={calendar.id}
            value={calendar.id}
            className="pl-3.25 max-md:min-h-11"
          >
            <OptionDot color={calendar.color} />
            <span className="truncate">{calendar.name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Chips shown before "+N": about two rows. */
const CHIPS_SHOWN = 8

function FieldsSummary({ names }: { names: readonly string[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)

  // The box grows or shrinks to the new height in 180ms; no motion if the
  // person asked for less.
  function toggle() {
    const node = box.current
    const from = node?.offsetHeight ?? 0
    flushSync(() => setExpanded((value) => !value))
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return
    node.animate(
      [{ height: `${from}px` }, { height: `${node.offsetHeight}px` }],
      { duration: 180, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }
    )
  }
  const labelId = useId()
  const hidden = names.length - CHIPS_SHOWN
  const collapsed = hidden > 0 && !expanded
  const shown = collapsed ? names.slice(0, CHIPS_SHOWN) : names
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="group"
      aria-labelledby={labelId}
      className="flex flex-col gap-1.5"
    >
      <Label id={labelId}>Campos</Label>
      {names.length === 0 ? (
        <p className="px-0.5 text-sm text-muted-foreground">
          Nenhum ainda. Escreva um nome entre chaves, como {"{Cliente}"}, no
          título ou na descrição.
        </p>
      ) : (
        <div ref={box} className="overflow-hidden">
          <ul className="flex flex-wrap gap-1.5">
            {shown.map((name) => (
              <li key={name} className="max-w-full min-w-0 text-sm">
                <FieldChip className="px-2 py-0.5">{name}</FieldChip>
              </li>
            ))}
            {hidden > 0 ? (
              <li className="text-sm">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={toggle}
                  className="inline-block cursor-pointer rounded-[5px] px-2 py-0.5 text-[0.92em] leading-[1.35] text-muted-foreground transition-[color,background-color,scale] duration-150 outline-none [-webkit-tap-highlight-color:transparent] hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.96] pointer-coarse:py-2"
                >
                  {expanded ? "Mostrar menos" : `+${hidden}`}
                </button>
              </li>
            ) : null}
          </ul>
        </div>
      )}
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
  const labelId = useId()
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="group"
      aria-labelledby={labelId}
      className="flex flex-col gap-1.5"
    >
      <Label id={labelId}>Prévia</Label>
      <TemplatePreview title={title} description={description} />
    </div>
  )
}

const FOOTER =
  "flex items-center gap-2 border-t px-5 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
const BUTTON = "h-11 rounded-lg sm:h-10"

/** The read-only look of a template, for people who cannot edit them. */
export function TemplatePeek({
  template,
  calendar,
  onClose,
}: {
  template: Template
  calendar: CalendarOption | undefined
  onClose: () => void
}) {
  // Only the text matters, not the usage counters.
  const { title, description } = template
  const summary = useMemo<TemplateSummary>(
    () => summarize({ title, description }),
    [title, description]
  )
  const titleLabel = useId()
  const descriptionLabel = useId()
  const names = templateFieldNames(title, description)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-1 px-5 pt-5 pr-16 pb-4">
        <h2 className="font-display text-xl leading-tight font-medium tracking-tight [overflow-wrap:anywhere]">
          {template.name}
        </h2>
        {calendar ? (
          <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <OptionDot color={calendar.color} />
            <span className="truncate">{calendar.name}</span>
          </p>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto border-t px-5 pt-5 pb-6">
        <div
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
          role="group"
          aria-labelledby={titleLabel}
          className="flex flex-col gap-1.5"
        >
          <Label id={titleLabel}>Título do evento</Label>
          <p className="px-0.5 text-sm leading-6 [overflow-wrap:anywhere]">
            <ChipText statics={summary.statics} fields={summary.fields} />
          </p>
        </div>
        {template.description ? (
          <div
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
            role="group"
            aria-labelledby={descriptionLabel}
            className="flex flex-col gap-1.5"
          >
            <Label id={descriptionLabel}>Descrição</Label>
            <p className="px-0.5 text-sm leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-muted-foreground">
              {template.description}
            </p>
          </div>
        ) : null}
        <FieldsSummary names={names} />
        <PreviewBlock
          title={template.title}
          description={template.description}
        />
      </div>
      <div className={`${FOOTER} justify-end`}>
        <Button
          type="button"
          variant="outline"
          className={BUTTON}
          onClick={onClose}
        >
          Fechar
        </Button>
      </div>
    </div>
  )
}

/** Create (`template` is null) or edit one template. */
export function TemplateEditor({
  template,
  calendars,
  calendarsLoading,
  canDelete,
  onDirtyChange,
  onUnmount,
  onClose,
  onRequestClose,
  onDelete,
}: {
  template: Template | null
  calendars: readonly CalendarOption[]
  calendarsLoading: boolean
  canDelete: boolean
  onDirtyChange: (dirty: boolean) => void
  /** The editor left the screen, with whether it held unsaved edits. */
  onUnmount: (wasDirty: boolean) => void
  /** Leave without asking: it was saved. */
  onClose: () => void
  /** Leave if nothing is lost, else ask first. */
  onRequestClose: () => void
  onDelete: (template: Template) => void
}) {
  const uid = useId()
  const calendarId = `${uid}-calendar`
  const calendarHelp = `${calendarId}-help`
  const titleId = `${uid}-title`
  const descriptionId = `${uid}-description`
  const titleHelp = `${titleId}-help`
  const descriptionHelp = `${descriptionId}-help`
  const nameHelp = `${TEMPLATE_NAME_ID}-help`

  const create = useCreateTemplate()
  const update = useUpdateTemplate()
  const titleField = useRef<AuthoringHandle>(null)
  const descriptionField = useRef<AuthoringHandle>(null)
  const [confirming, setConfirming] = useState(false)

  const savedName = template?.name ?? ""
  const savedCalendar = template?.calendarId ?? NONE
  const savedTitle = template?.title ?? ""
  const savedDescription = template?.description ?? ""
  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: savedName,
      calendarId: savedCalendar,
      title: savedTitle,
      description: savedDescription,
    },
  })
  const { control, register, handleSubmit, setError, setFocus } = form
  const { errors, isDirty, isSubmitting, dirtyFields } = form.formState
  const dirtyNow = useRef(false)

  // A remote edit refetches the template: untouched fields follow it, and a
  // form with edits keeps them (they win over the newer values).
  useEffect(() => {
    if (dirtyNow.current) return
    form.reset({
      name: savedName,
      calendarId: savedCalendar,
      title: savedTitle,
      description: savedDescription,
    })
  }, [form, savedName, savedCalendar, savedTitle, savedDescription])
  const [title, description] = useWatch({
    control,
    name: ["title", "description"],
  })

  useEffect(() => {
    dirtyNow.current = isDirty
    onDirtyChange(isDirty)
  }, [isDirty, onDirtyChange])

  // Gone (closed, or the permission to edit was revoked): nothing left to lose.
  useEffect(
    () => () => {
      onUnmount(dirtyNow.current)
    },
    [onUnmount]
  )

  // A calendar the viewer cannot see still belongs to the template.
  const options =
    !calendarsLoading &&
    template?.calendarId &&
    !calendars.some((c) => c.id === template.calendarId)
      ? [
          ...calendars,
          {
            id: template.calendarId,
            name: "Calendário indisponível",
            color: null,
          },
        ]
      : calendars

  const name = useWatch({ control, name: "name" })
  // Typing a brace is not yet a mistake: the warning waits for the field to
  // be left (a save checks it too).
  const [left, setLeft] = useState({ title: false, description: false })
  const leave = (key: "title" | "description") => () =>
    setLeft((current) => (current[key] ? current : { ...current, [key]: true }))
  const names = templateFieldNames(title, description)
  // A brace left open warns once the field is left; the other errors wait for a save.
  const titleError =
    errors.title?.message ??
    (left.title && unclosedBrace(title) ? UNCLOSED_MESSAGE : null)
  const descriptionError =
    errors.description?.message ??
    (left.description && unclosedBrace(description) ? UNCLOSED_MESSAGE : null)

  const submit = handleSubmit(async (values) => {
    const input = {
      name: values.name,
      title: values.title,
      description: values.description,
      calendarId: values.calendarId === NONE ? null : values.calendarId,
    }
    try {
      if (template) {
        if (isDirty) {
          // Only what changed, so a remote edit of another field is kept.
          const patch: Partial<typeof input> = {}
          if (dirtyFields.name) patch.name = input.name
          if (dirtyFields.title) patch.title = input.title
          if (dirtyFields.description) patch.description = input.description
          if (dirtyFields.calendarId) patch.calendarId = input.calendarId
          await update.mutateAsync({ id: template.id, ...patch })
          toast("Alterações salvas")
        }
      } else {
        await create.mutateAsync(input)
        toast("Modelo criado")
      }
    } catch (error) {
      if (isApiError(error) && error.code === "TEMPLATE_NAME_TAKEN") {
        setError("name", { message: "Já existe um modelo com esse nome." })
        setFocus("name")
      } else if (isApiError(error) && error.code === "TEMPLATE_LIMIT") {
        toast.error(
          `O espaço atingiu o limite de ${MAXIMUM_TEMPLATES} modelos. Exclua um para criar outro.`
        )
      } else if (
        isApiError(error) &&
        error.code === "TEMPLATE_CALENDAR_INVALID"
      ) {
        setError("calendarId", {
          message: "Esse calendário não está mais disponível.",
        })
      } else {
        toast.error(
          apiErrorMessage(
            error,
            "Não foi possível salvar o modelo. Tente novamente."
          )
        )
      }
      return
    }
    onClose()
  })

  const nameRegistration = register("name")

  return (
    <>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- ⌘↵ saves from anywhere in the form */}
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return
          if (event.metaKey || event.ctrlKey) {
            event.preventDefault()
            void submit()
          } else if (event.target instanceof HTMLInputElement) {
            // A one-line field must not send the form by accident.
            event.preventDefault()
          }
        }}
      >
        <div className="flex flex-col gap-1 px-5 pt-5 pr-16 pb-4">
          <input
            {...nameRegistration}
            id={TEMPLATE_NAME_ID}
            type="text"
            placeholder="Nome do modelo"
            aria-label="Nome do modelo"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? nameHelp : undefined}
            autoComplete="off"
            enterKeyHint="next"
            maxLength={TEMPLATE_NAME_MAX}
            {...SWIPE_IGNORE}
            className="w-full min-w-0 truncate bg-transparent font-display text-xl leading-tight font-medium tracking-tight outline-none placeholder:text-muted-foreground/60"
          />
          {errors.name?.message ? (
            <ErrorLine id={nameHelp}>{errors.name.message}</ErrorLine>
          ) : name.length >= NAME_COUNT_FROM ? (
            <p className="px-0.5 text-xs text-muted-foreground tabular-nums">
              {name.length}/{TEMPLATE_NAME_MAX}
            </p>
          ) : null}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain border-t px-5 pt-5 pb-6">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={calendarId}>Calendário</Label>
            <Controller
              control={control}
              name="calendarId"
              render={({ field }) => (
                <CalendarSelect
                  id={calendarId}
                  calendars={options}
                  value={field.value}
                  loading={calendarsLoading}
                  invalid={Boolean(errors.calendarId)}
                  describedBy={errors.calendarId ? calendarHelp : undefined}
                  onChange={field.onChange}
                />
              )}
            />
            {errors.calendarId?.message ? (
              <ErrorLine id={calendarHelp}>
                {errors.calendarId.message}
              </ErrorLine>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor={titleId}
              help={<TemplatesHelpButton small />}
              aside={
                <InsertButton onClick={() => titleField.current?.insert()} />
              }
            >
              Título do evento
            </Label>
            <Controller
              control={control}
              name="title"
              render={({ field }) => (
                <AuthoringField
                  ref={titleField}
                  id={titleId}
                  value={field.value}
                  onChange={field.onChange}
                  label="Título do evento"
                  placeholder="Audiência — {Cliente}"
                  onBlur={leave("title")}
                  invalid={Boolean(titleError)}
                  describedBy={titleError ? titleHelp : undefined}
                />
              )}
            />
            {titleError ? (
              <ErrorLine id={titleHelp}>{titleError}</ErrorLine>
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
            <Controller
              control={control}
              name="description"
              render={({ field }) => (
                <AuthoringField
                  ref={descriptionField}
                  id={descriptionId}
                  multiline
                  value={field.value}
                  onChange={field.onChange}
                  label="Descrição"
                  placeholder={"Processo nº {Nº do processo}\nVara: {Vara}"}
                  maxLength={TEMPLATE_DESCRIPTION_MAX}
                  onBlur={leave("description")}
                  invalid={Boolean(descriptionError)}
                  describedBy={descriptionError ? descriptionHelp : undefined}
                />
              )}
            />
            {descriptionError ? (
              <ErrorLine id={descriptionHelp}>{descriptionError}</ErrorLine>
            ) : null}
          </div>

          <FieldsSummary names={names} />
          <PreviewBlock title={title} description={description} />
        </div>

        <div className={FOOTER}>
          {template && canDelete ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirming(true)}
              className={`${BUTTON} text-destructive hover:bg-destructive/10 hover:text-destructive`}
            >
              <IconTrash aria-hidden />
              Excluir modelo
            </Button>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              className={BUTTON}
              onClick={onRequestClose}
            >
              Cancelar
            </Button>
            <SubmitButton
              pending={isSubmitting}
              className="h-11 w-auto sm:h-10"
            >
              Salvar
              <KbdHint />
            </SubmitButton>
          </div>
        </div>
      </form>

      {template ? (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="[overflow-wrap:anywhere]">
                Excluir “{template.name}”?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Eventos já criados não mudam.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel size="lg" className={BUTTON}>
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                size="lg"
                className={BUTTON}
                onClick={() => {
                  setConfirming(false)
                  onDelete(template)
                }}
              >
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  )
}
