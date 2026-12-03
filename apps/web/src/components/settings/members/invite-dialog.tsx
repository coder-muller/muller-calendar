import { useEffect, useEffectEvent, useRef, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"
import type { z } from "zod"
import {
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
} from "@tabler/icons-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Button } from "@workspace/ui/components/button"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"

import { OutlineButton, SubmitButton } from "@/components/auth/submit-button"
import { FormError } from "@/components/auth/text-field"
import { EmailChipsInput } from "@/components/spaces/email-chips-input"
import { RoleSelect } from "@/components/spaces/role-select"
import { apiErrorMessage } from "@/lib/api"
import { useInviteMembers } from "@/lib/spaces/member-mutations"
import { inviteSchema, isValidEmail } from "@/lib/spaces/schemas"
import type { InviteResult, InviteStatus, SpaceRole } from "@/lib/spaces/types"

type Values = z.input<typeof inviteSchema>

const OUTCOME: Record<InviteStatus, { text: string; problem: boolean }> = {
  invited: { text: "Convite enviado", problem: false },
  already_member: { text: "Já faz parte do espaço", problem: false },
  already_invited: { text: "Já tem um convite pendente", problem: false },
  invalid: { text: "E-mail inválido", problem: true },
  failed: {
    text: "Não foi possível enviar agora — reenvie depois em Membros",
    problem: true,
  },
}

function defaultRole(roles: SpaceRole[]): string {
  const assignable = roles.filter((role) => role.assignable && !role.isOwner)
  return (
    (assignable.find((role) => role.role === "member") ?? assignable[0])
      ?.role ?? ""
  )
}

function isApplePlatform(): boolean {
  const nav: Navigator & { userAgentData?: { platform?: string } } = navigator
  const platform = nav.userAgentData?.platform ?? nav.platform
  return /mac|iphone|ipad/i.test(platform)
}

/** Two small key caps for the send shortcut, on the primary button. Hidden on touch and phones. */
function ShortcutHint({ mac }: { mac: boolean }) {
  const cap =
    "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-primary-foreground/15 px-1 font-sans text-[11px] leading-none font-medium text-primary-foreground/80"

  return (
    <span
      aria-hidden
      className="ml-2 hidden items-center gap-0.5 sm:inline-flex pointer-coarse:hidden"
    >
      <kbd className={cap}>{mac ? "⌘" : "Ctrl"}</kbd>
      <kbd className={cap}>↵</kbd>
    </span>
  )
}

export function InviteDialog({
  open,
  onOpenChange,
  roles,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  roles: SpaceRole[]
}) {
  // Escape, the overlay and the X must not close the dialog mid-send: the
  // result would be lost, and sending again would double-invite.
  const [busy, setBusy] = useState(false)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">
            Convidar para o espaço
          </DialogTitle>
          <DialogDescription>
            Cada pessoa recebe um e-mail com o convite, que vale por 7 dias.
          </DialogDescription>
        </DialogHeader>
        <InviteBody
          roles={roles}
          onBusyChange={setBusy}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function InviteBody({
  roles,
  onBusyChange,
  onClose,
}: {
  roles: SpaceRole[]
  onBusyChange: (busy: boolean) => void
  onClose: () => void
}) {
  const invite = useInviteMembers()
  const [results, setResults] = useState<InviteResult[] | null>(null)
  const [mac] = useState(isApplePlatform)
  const form = useForm<Values, unknown, z.output<typeof inviteSchema>>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { emails: [], role: defaultRole(roles) },
  })
  const { errors, isSubmitting } = form.formState
  const emails = useWatch({ control: form.control, name: "emails" })

  // Lets the dialog refuse Escape, the overlay and the X while sending.
  useEffect(() => {
    onBusyChange(isSubmitting)
  }, [isSubmitting, onBusyChange])

  const resultsRef = useRef<HTMLOutputElement>(null)
  const refocusInput = useRef(false)

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      setResults(await invite.mutateAsync(values))
    } catch (error) {
      form.setError("root", {
        message: apiErrorMessage(
          error,
          "Não foi possível enviar os convites. Tente novamente."
        ),
      })
    }
  })

  // Cmd/Ctrl+Enter sends from anywhere in the dialog (it is modal), unless a
  // send is already running.
  const showingForm = results === null
  const sendFromKeyboard = useEffectEvent((event: KeyboardEvent) => {
    if (isSubmitting) return
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault()
      void onSubmit()
    }
  })

  useEffect(() => {
    if (!showingForm) return undefined

    function onKeyDown(event: KeyboardEvent) {
      sendFromKeyboard(event)
    }

    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [showingForm])

  // The form is replaced by the results (or comes back): focus follows, or
  // it would be left on a removed button.
  useEffect(() => {
    if (results) {
      resultsRef.current?.focus()
    } else if (refocusInput.current) {
      refocusInput.current = false
      form.setFocus("emails")
    }
  }, [results, form])

  if (results) {
    const invalid = results.filter((result) => result.status === "invalid")
    const sent = results.filter((result) => result.status === "invited").length

    return (
      <div className="flex animate-quiet-fade flex-col gap-5">
        <output
          ref={resultsRef}
          tabIndex={-1}
          className="text-sm font-medium outline-none"
        >
          {sent === 0
            ? "Nenhum convite novo foi enviado."
            : sent === 1
              ? "1 convite enviado."
              : `${sent} convites enviados.`}
        </output>
        <ul className="flex max-h-[min(20rem,45svh)] flex-col overflow-y-auto">
          {results.map((result) => {
            const outcome = OUTCOME[result.status]
            const Icon = outcome.problem
              ? IconAlertTriangle
              : result.status === "invited"
                ? IconCheck
                : IconInfoCircle

            return (
              <li
                key={result.email}
                className="flex items-start gap-3 border-b py-2.5 text-sm first:border-t last:border-b-0"
              >
                <Icon
                  aria-hidden
                  className={
                    outcome.problem
                      ? "mt-0.5 size-4 shrink-0 text-destructive"
                      : "mt-0.5 size-4 shrink-0 text-muted-foreground"
                  }
                />
                <div className="flex min-w-0 flex-col">
                  <span className="truncate">{result.email}</span>
                  <span className="text-xs text-muted-foreground">
                    {outcome.text}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {invalid.length > 0 ? (
            <OutlineButton
              className="sm:w-auto"
              onClick={() => {
                form.reset({
                  emails: invalid.map((result) => result.email),
                  role: form.getValues("role"),
                })
                refocusInput.current = true
                setResults(null)
              }}
            >
              Corrigir e-mails inválidos
            </OutlineButton>
          ) : null}
          <Button
            size="lg"
            className="h-11 rounded-lg sm:w-auto"
            onClick={onClose}
          >
            Concluir
          </Button>
        </div>
      </div>
    )
  }

  // Only valid addresses become invitations, so only they are counted.
  const count = emails.filter(isValidEmail).length

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <Controller
        control={form.control}
        name="emails"
        render={({ field }) => (
          <Field data-invalid={errors.emails ? true : undefined}>
            <FieldLabel
              htmlFor="invite-emails"
              className="text-xs text-muted-foreground"
            >
              E-mails
            </FieldLabel>
            <EmailChipsInput
              id="invite-emails"
              ref={field.ref}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={isSubmitting}
              invalid={Boolean(errors.emails)}
              aria-describedby={
                errors.emails ? "invite-emails-error" : undefined
              }
            />
            <FieldError
              id="invite-emails-error"
              errors={[errors.emails]}
              className="animate-message-in text-xs"
            />
          </Field>
        )}
      />

      <Controller
        control={form.control}
        name="role"
        render={({ field }) => (
          <Field data-invalid={errors.role ? true : undefined}>
            <FieldLabel
              htmlFor="invite-role"
              className="text-xs text-muted-foreground"
            >
              Cargo
            </FieldLabel>
            <RoleSelect
              id="invite-role"
              roles={roles}
              value={field.value}
              onValueChange={field.onChange}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.role)}
            />
            <FieldError errors={[errors.role]} className="text-xs" />
          </Field>
        )}
      />

      <div className="flex flex-col gap-3">
        <FormError error={errors.root} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <OutlineButton
            className="sm:w-auto"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Cancelar
          </OutlineButton>
          <SubmitButton
            className="sm:w-auto"
            pending={isSubmitting}
            aria-keyshortcuts={mac ? "Meta+Enter" : "Control+Enter"}
          >
            {count > 1 ? `Enviar ${count} convites` : "Enviar convite"}
            <ShortcutHint mac={mac} />
          </SubmitButton>
        </div>
      </div>
    </form>
  )
}
