import { useEffect, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { CALENDAR_ACCESS_LEVELS } from "api/calendar-shared"
import type { PermissionCatalogEntry } from "api/spaces-shared"
import { IconCheck, IconX } from "@tabler/icons-react"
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
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/sheet"
import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

import { SubmitButton } from "@/components/auth/submit-button"
import { FormError, TextField } from "@/components/auth/text-field"
import {
  CalendarAccessSection,
  prefilledLevels,
} from "@/components/settings/roles/calendar-access-section"
import {
  memberCountLabel,
  toKey,
  toKeys,
  toPermissionMap,
} from "@/components/settings/roles/role-summary"
import { apiErrorMessage } from "@/lib/api"
import { can } from "@/lib/spaces/queries"
import {
  useCreateRole,
  useDeleteRole,
  useRenameOwnerRole,
  useUpdateRole,
} from "@/lib/spaces/role-mutations"
import { roleLabelSchema } from "@/lib/spaces/schemas"
import type { CurrentSpace, RoleCalendar, SpaceRole } from "@/lib/spaces/types"
import { toast } from "@/lib/toast"

const schema = z.object({
  label: roleLabelSchema,
  permissions: z.array(z.string()),
  calendarAccess: z.object({
    restricted: z.boolean(),
    levels: z.record(z.string(), z.enum(CALENDAR_ACCESS_LEVELS)),
  }),
})
type Input = z.input<typeof schema>
type Output = z.output<typeof schema>

export type EditorTarget =
  | { kind: "create" }
  | { kind: "edit"; role: SpaceRole }

/** `can` for catalog entries, whose names arrive as plain strings. */
function canDo(me: CurrentSpace["me"], resource: string, action: string) {
  return me.isOwner || (me.permissions[resource]?.includes(action) ?? false)
}

const SAVED_VISIBLE_MS = 2200

/** Why a role cannot be deleted right now, if it cannot. */
function deleteBlocker(role: SpaceRole): string | null {
  if (role.memberCount > 0) {
    return `${role.memberCount} ${memberCountLabel(role.memberCount)} ${
      role.memberCount === 1 ? "usa" : "usam"
    } este cargo. Troque o cargo deles para poder excluir.`
  }
  return null
}

/**
 * One panel for creating and editing a role. A side sheet (full width on a
 * phone) rather than a dialog: the catalog is a long list that scrolls under a
 * pinned header and footer, and the roles list stays visible behind it so the
 * change reads as belonging to that row.
 */
export function RoleEditor({
  target,
  open,
  catalog,
  calendars,
  canGrantAllCalendars,
  me,
  onClose,
  onDeleted,
}: {
  target: EditorTarget
  open: boolean
  catalog: readonly PermissionCatalogEntry[]
  /** The shared calendars I can see: what a restricted role can be given. */
  calendars: readonly RoleCalendar[]
  /** I reach every calendar myself, so I may hand that out. */
  canGrantAllCalendars: boolean
  me: CurrentSpace["me"]
  /** The panel finished closing for any reason. */
  onClose: () => void
  onDeleted: (label: string) => void
}) {
  const role = target.kind === "edit" ? target.role : null
  const isCreate = target.kind === "create"

  // The owner role only has a name to change, and only the owner may.
  const isOwnerRole = role?.isOwner ?? false

  const canWrite = isCreate
    ? can(me, "ac", "create")
    : isOwnerRole
      ? me.isOwner
      : can(me, "ac", "update") && (role?.assignable ?? false)
  const canDelete = role !== null && !isOwnerRole && can(me, "ac", "delete")

  const create = useCreateRole()
  const update = useUpdateRole()
  const remove = useDeleteRole()
  const renameOwner = useRenameOwnerRole()

  const [saved, setSaved] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const initial: Input = {
    label: role?.label ?? "",
    permissions: role ? toKeys(role.permissions, catalog) : [],
    calendarAccess: role?.calendarAccess ?? newRoleCalendarAccess(),
  }

  // Someone who does not reach every calendar cannot create an unrestricted
  // role (the API answers 403), so theirs start restricted to what they see.
  function newRoleCalendarAccess(): Input["calendarAccess"] {
    if (canGrantAllCalendars) return { restricted: false, levels: {} }
    return {
      restricted: true,
      levels: prefilledLevels(calendars),
    }
  }

  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  })

  // Whoever manages calendars always reaches all of them: the section locks.
  const checked = useWatch({ control, name: "permissions" })
  const managesCalendars = checked.some((key) => key.startsWith("calendar:"))

  // "Salvo" fades after a moment; editing again takes it away at once.
  useEffect(() => {
    if (!saved) return undefined
    const timer = setTimeout(() => setSaved(false), SAVED_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [saved])

  function requestClose() {
    if (isDirty) setDiscardOpen(true)
    else onClose()
  }

  async function onSubmit(values: Output) {
    try {
      const permissions = toPermissionMap(values.permissions)
      if (role?.isOwner) {
        await renameOwner.mutateAsync({ label: values.label })
        reset({ ...initial, label: values.label })
        setSaved(true)
      } else if (role) {
        if (role.id === null) return
        await update.mutateAsync({
          id: role.id,
          label: values.label,
          permissions,
          calendarAccess: values.calendarAccess,
        })
        reset({
          label: values.label,
          permissions: values.permissions,
          calendarAccess: values.calendarAccess,
        })
        setSaved(true)
      } else {
        await create.mutateAsync({
          label: values.label,
          permissions,
          calendarAccess: values.calendarAccess,
        })
        // The new row entering the list is the confirmation.
        reset(values)
        onClose()
      }
    } catch (failure) {
      setError("root", {
        message: apiErrorMessage(
          failure,
          "Não foi possível salvar o cargo. Tente novamente."
        ),
      })
    }
  }

  async function confirmDelete() {
    if (!role || role.id === null) return
    setDeleteError(null)
    try {
      await remove.mutateAsync({ id: role.id })
      setDeleteOpen(false)
      reset(initial)
      toast.success(`Cargo “${role.label}” excluído`)
      onDeleted(role.label)
    } catch (failure) {
      setDeleteError(
        apiErrorMessage(failure, "Não foi possível excluir. Tente novamente.")
      )
    }
  }

  const pending = create.isPending || update.isPending || renameOwner.isPending
  const blocker = role ? deleteBlocker(role) : null
  const title = isCreate ? "Novo cargo" : (role?.label ?? "Cargo")

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose()
        }}
      >
        <SheetContent
          showCloseButton={false}
          className="data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        >
          <form
            noValidate
            onSubmit={handleSubmit(onSubmit)}
            className="flex min-h-0 flex-1 flex-col"
          >
            <SheetHeader className="relative gap-1 border-b p-4 pr-16 sm:p-6 sm:pr-16">
              <SheetTitle className="font-display text-lg [overflow-wrap:anywhere]">
                {title}
              </SheetTitle>
              <SheetDescription>
                {isCreate
                  ? "Dê um nome e escolha o que este cargo pode fazer."
                  : canWrite
                    ? isOwnerRole
                      ? "Este nome vale só para este espaço."
                      : "Mudanças valem para todos que têm este cargo."
                    : "Você pode ver este cargo, mas não alterá-lo."}
              </SheetDescription>
              <SheetClose
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Fechar"
                    className="absolute top-3 right-3 size-11 sm:top-4 sm:right-4 sm:size-9"
                  />
                }
              >
                <IconX aria-hidden />
              </SheetClose>
            </SheetHeader>

            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-4 sm:p-6">
              <TextField
                id="role-label"
                label="Nome do cargo"
                placeholder="Ex.: Recepção"
                autoComplete="off"
                disabled={!canWrite}
                error={errors.label}
                {...register("label")}
              />

              {isOwnerRole ? (
                <p className="text-sm text-pretty text-muted-foreground">
                  O cargo de dono tem todas as permissões, não pode ser excluído
                  e só é passado pela transferência de propriedade.
                </p>
              ) : (
                <>
                  <Controller
                    control={control}
                    name="permissions"
                    render={({ field }) => (
                      <PermissionPicker
                        catalog={catalog}
                        me={me}
                        value={field.value}
                        disabled={!canWrite}
                        onChange={field.onChange}
                      />
                    )}
                  />

                  <Controller
                    control={control}
                    name="calendarAccess"
                    render={({ field }) => (
                      <CalendarAccessSection
                        calendars={calendars}
                        value={field.value}
                        locked={managesCalendars}
                        disabled={!canWrite}
                        saved={initial.calendarAccess}
                        canOpenAll={
                          canGrantAllCalendars ||
                          (!isCreate && !initial.calendarAccess.restricted)
                        }
                        onChange={field.onChange}
                      />
                    )}
                  />
                </>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t bg-popover p-4 sm:px-6">
              <FormError error={errors.root} />
              {blocker && canDelete ? (
                <p
                  id="role-delete-reason"
                  className="text-xs text-pretty text-muted-foreground"
                >
                  {blocker}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {canDelete ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="lg"
                    className="h-11 rounded-lg sm:h-9"
                    disabled={blocker !== null}
                    aria-describedby={
                      blocker ? "role-delete-reason" : undefined
                    }
                    onClick={() => {
                      setDeleteError(null)
                      setDeleteOpen(true)
                    }}
                  >
                    Excluir cargo
                  </Button>
                ) : (
                  <span />
                )}
                {canWrite ? (
                  <div className="flex items-center gap-3">
                    <output
                      aria-live="polite"
                      className="min-w-12 text-right text-sm text-muted-foreground"
                    >
                      {saved && !isDirty ? (
                        <span className="inline-flex animate-quiet-fade items-center gap-1">
                          <IconCheck aria-hidden className="size-3.5" />
                          Salvo
                        </span>
                      ) : null}
                    </output>
                    <SubmitButton
                      pending={pending}
                      disabled={!isDirty}
                      className="w-auto px-5 sm:h-9"
                    >
                      {isCreate ? "Criar cargo" : "Salvar"}
                    </SubmitButton>
                  </div>
                ) : null}
              </div>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              O que você mudou neste cargo ainda não foi salvo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="lg" className="h-11 rounded-lg sm:h-10">
              Continuar editando
            </AlertDialogCancel>
            <AlertDialogAction
              size="lg"
              className="h-11 rounded-lg sm:h-10"
              onClick={() => {
                setDiscardOpen(false)
                onClose()
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={(next) => {
          if (!remove.isPending) setDeleteOpen(next)
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{role?.label}”?</AlertDialogTitle>
            <AlertDialogDescription>
              O cargo deixa de existir. Isso não pode ser desfeito.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? (
            <p
              role="alert"
              className="animate-message-in text-sm text-destructive"
            >
              {deleteError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={remove.isPending}
              size="lg"
              className="h-11 rounded-lg sm:h-10"
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              size="lg"
              className="h-11 rounded-lg sm:h-10"
              disabled={remove.isPending}
              aria-busy={remove.isPending || undefined}
              onClick={(event) => {
                event.preventDefault()
                void confirmDelete()
              }}
            >
              {remove.isPending ? <Spinner aria-hidden /> : null}
              Excluir cargo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function PermissionPicker({
  catalog,
  me,
  value,
  disabled,
  onChange,
}: {
  catalog: readonly PermissionCatalogEntry[]
  me: CurrentSpace["me"]
  value: string[]
  disabled: boolean
  onChange: (next: string[]) => void
}) {
  const order = catalog.flatMap((entry) =>
    entry.actions.map(({ action }) => toKey(entry.resource, action))
  )

  function toggle(key: string, checked: boolean) {
    // Catalog order, so the same choice is never "dirty" for being reordered.
    onChange(
      order.filter((item) => (item === key ? checked : value.includes(item)))
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {catalog.map((entry) => {
        const granted = entry.actions.filter(({ action }) =>
          value.includes(toKey(entry.resource, action))
        ).length

        return (
          <fieldset
            key={entry.resource}
            className="flex min-w-0 flex-col gap-1"
          >
            <legend className="sr-only">{entry.label}</legend>
            <div
              aria-hidden
              className="flex items-baseline justify-between px-2 pb-1"
            >
              <span className="text-xs font-medium text-muted-foreground">
                {entry.label}
              </span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {granted}/{entry.actions.length}
              </span>
            </div>
            <ul className="flex flex-col rounded-xl border bg-card">
              {entry.actions.map(({ action, label, description }) => {
                const key = toKey(entry.resource, action)
                const checked = value.includes(key)
                const unavailable = !canDo(me, entry.resource, action)
                const locked = disabled || unavailable
                const id = `perm-${entry.resource}-${action}`

                return (
                  <li key={key} className="border-b last:border-b-0">
                    <label
                      htmlFor={id}
                      className={cn(
                        "flex min-h-14 items-start gap-3 px-3 py-3 first:rounded-t-xl last:rounded-b-xl",
                        locked
                          ? "cursor-not-allowed"
                          : "cursor-pointer hover:bg-muted/50"
                      )}
                    >
                      <Checkbox
                        id={id}
                        checked={checked}
                        disabled={locked}
                        aria-describedby={`${id}-hint`}
                        onCheckedChange={(next) => toggle(key, next)}
                        className="mt-0.5"
                      />
                      <span
                        className={cn(
                          "flex min-w-0 flex-col gap-0.5",
                          locked && "opacity-60"
                        )}
                      >
                        <span className="text-sm font-medium">{label}</span>
                        <span
                          id={`${id}-hint`}
                          className="text-xs text-pretty text-muted-foreground"
                        >
                          {unavailable && !disabled
                            ? "Você não tem essa permissão."
                            : description}
                        </span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </fieldset>
        )
      })}
    </div>
  )
}
