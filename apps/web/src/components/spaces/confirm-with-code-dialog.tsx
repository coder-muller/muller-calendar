import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { CONFIRMATION_CODE_LENGTH } from "api/spaces-shared"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Field, FieldLabel } from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import { Spinner } from "@workspace/ui/components/spinner"

import { OtpCodeField } from "@/components/auth/otp-code-field"
import { OtpStatus } from "@/components/auth/otp-status"
import { ResendCodeButton } from "@/components/auth/resend-code-button"
import type { ResendOutcome } from "@/components/auth/run-resend"
import { apiErrorMessage, isApiError } from "@/lib/api"
import { useConfirmationCode } from "@/lib/account/mutations"
import { useSessionUser } from "@/lib/auth/use-session-user"
import type { ConfirmationAction } from "@/lib/spaces/types"

type SendState = "sending" | "sent" | "failed"

export type ConfirmWithCodeDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Which e-mail the server sends: it also scopes the code to this action. */
  action: ConfirmationAction
  /** Names the action and its object: "Excluir o espaço Casa?". */
  title: string
  /** The consequence, in plain words: what is lost and what cannot be undone. */
  description: ReactNode
  /** Verb plus object: "Excluir espaço". */
  confirmLabel: string
  /** Asks to type this name first (a space or an account). */
  confirmName?: { expected: string; label?: string }
  /**
   * Runs with the typed code (and name) when the person confirms: send it
   * with the caller's own payload. Throw (e.g. an `ApiError`) to keep the
   * dialog open and show why; `INVALID_CODE` shakes and clears the field.
   * The dialog closes when it resolves.
   */
  onConfirm: (input: { code: string; confirmName?: string }) => Promise<unknown>
  /** Extra content between the explanation and the code (choices, a list). */
  children?: ReactNode
}

/**
 * The one confirmation for destructive actions: it explains the consequence,
 * e-mails a 6-digit code the moment it opens, and asks for that code (and,
 * when `confirmName` is set, the name) before the confirm button enables.
 * Not auto-submitted on the last digit, because the action cannot be undone.
 */
export function ConfirmWithCodeDialog({
  open,
  onOpenChange,
  ...rest
}: ConfirmWithCodeDialogProps) {
  const [pending, setPending] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // A request in flight cannot be taken back by dismissing the dialog.
        if (!pending) onOpenChange(next)
      }}
    >
      <DialogContent
        showCloseButton={!pending}
        // The name field comes first when asked for; otherwise the code.
        initialFocus={() =>
          rest.confirmName ? nameRef.current : codeRef.current
        }
        className="sm:max-w-md"
      >
        <ConfirmBody
          {...rest}
          pending={pending}
          setPending={setPending}
          nameRef={nameRef}
          codeRef={codeRef}
          close={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function ConfirmBody({
  action,
  title,
  description,
  confirmLabel,
  confirmName,
  onConfirm,
  children,
  pending,
  setPending,
  nameRef,
  codeRef,
  close,
}: Omit<ConfirmWithCodeDialogProps, "open" | "onOpenChange"> & {
  pending: boolean
  setPending: (pending: boolean) => void
  nameRef: RefObject<HTMLInputElement | null>
  codeRef: RefObject<HTMLInputElement | null>
  close: () => void
}) {
  const user = useSessionUser()
  const sender = useConfirmationCode()
  const [sendState, setSendState] = useState<SendState>("sending")
  const [code, setCode] = useState("")
  const [name, setName] = useState("")
  const [rejected, setRejected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const requested = useRef(false)

  const nameOk = !confirmName || name.trim() === confirmName.expected.trim()
  const ready = code.length === CONFIRMATION_CODE_LENGTH && nameOk && !pending

  // The code goes out once per opening (StrictMode runs effects twice).
  useEffect(() => {
    if (requested.current) return
    requested.current = true

    sender.mutate(
      { action },
      {
        onSuccess: () => setSendState("sent"),
        onError: (failure) => {
          // A code sent a moment ago is still valid: carry on with that one.
          if (isApiError(failure) && failure.code === "COOLDOWN") {
            setSendState("sent")
            setNotice("Enviamos um código há pouco. Use o mais recente.")
            return
          }
          setSendState("failed")
          setError(
            apiErrorMessage(
              failure,
              "Não foi possível enviar o código. Toque em Reenviar código."
            )
          )
        },
      }
    )
  }, [action, sender])

  async function resend(): Promise<ResendOutcome> {
    try {
      await sender.mutateAsync({ action })
      setSendState("sent")
      setError(null)
      setRejected(false)
      setCode("")
      setNotice("Enviamos um novo código.")
      codeRef.current?.focus()
      return { sent: true }
    } catch (failure) {
      const rateLimited = isApiError(failure) && failure.code === "COOLDOWN"
      return {
        sent: false,
        rateLimited,
        message: apiErrorMessage(
          failure,
          "Não foi possível reenviar o código. Tente novamente."
        ),
      }
    }
  }

  async function confirm() {
    if (!ready) return

    setPending(true)
    setError(null)
    setNotice(null)

    try {
      await onConfirm({
        code,
        ...(confirmName ? { confirmName: name.trim() } : {}),
      })
      close()
    } catch (failure) {
      const wrongCode = isApiError(failure) && failure.code === "INVALID_CODE"
      setRejected(wrongCode)
      setError(
        apiErrorMessage(failure, "Não foi possível concluir. Tente novamente.")
      )
      if (wrongCode) setCode("")
      setPending(false)
      // The field was disabled while pending; give focus back once enabled.
      requestAnimationFrame(() => codeRef.current?.focus())
    }
  }

  const statusId = "confirm-code-status"

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void confirm()
      }}
      className="grid gap-6"
    >
      <DialogHeader>
        <DialogTitle className="text-base leading-snug text-balance">
          {title}
        </DialogTitle>
        <DialogDescription className="text-pretty">
          {description}
        </DialogDescription>
      </DialogHeader>

      {children}

      <div className="grid gap-5">
        {confirmName ? (
          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="confirm-name"
              className="text-xs text-muted-foreground"
            >
              {confirmName.label ?? "Digite o nome para confirmar"}
            </FieldLabel>
            <Input
              id="confirm-name"
              ref={nameRef}
              value={name}
              disabled={pending}
              autoComplete="off"
              placeholder={confirmName.expected}
              onChange={(event) => setName(event.target.value)}
              className="h-11 rounded-lg px-3.5"
            />
          </Field>
        ) : null}

        <Field className="gap-3">
          <FieldLabel
            htmlFor="confirm-code"
            className="text-sm font-normal text-pretty"
          >
            {sendState === "failed" ? (
              "Peça um código para continuar."
            ) : (
              <>
                Digite o código de {CONFIRMATION_CODE_LENGTH} dígitos que
                enviamos para{" "}
                <span className="font-medium [overflow-wrap:anywhere]">
                  {user?.email ?? "o seu e-mail"}
                </span>
                .
              </>
            )}
          </FieldLabel>
          <OtpCodeField
            id="confirm-code"
            inputRef={codeRef}
            value={code}
            disabled={pending}
            invalid={rejected}
            aria-describedby={statusId}
            onChange={(next) => {
              setCode(next)
              setRejected(false)
              setError(null)
              setNotice(null)
            }}
          />
          <OtpStatus
            id={statusId}
            notice={sendState === "sending" ? "Enviando o código…" : notice}
            error={error ? { message: error } : undefined}
          />
          {sendState === "sending" ? null : (
            <div className="flex justify-center">
              <ResendCodeButton
                onResend={resend}
                startCoolingDown={sendState === "sent"}
                disabled={pending}
              />
            </div>
          )}
        </Field>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 rounded-lg sm:h-10"
          disabled={pending}
          onClick={close}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          variant="destructive"
          size="lg"
          className="h-11 rounded-lg sm:h-10"
          disabled={!ready}
          aria-busy={pending || undefined}
        >
          {pending ? <Spinner role="presentation" aria-hidden /> : null}
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
