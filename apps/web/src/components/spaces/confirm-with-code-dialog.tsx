import { useRef, useState, type ReactNode, type RefObject } from "react"
import { LazyMotion, domAnimation } from "motion/react"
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
import {
  AnimatedHeight,
  StepTransition,
  type StepDirection,
} from "@/components/auth/step-transition"
import { apiErrorMessage, isApiError } from "@/lib/api"
import { useConfirmationCode } from "@/lib/account/mutations"
import { useSessionUser } from "@/lib/auth/use-session-user"
import type { ConfirmationAction } from "@/lib/spaces/types"

type Step = "intro" | "code"

const RECENT_CODE_NOTICE = "Enviamos um código há pouco. Use o mais recente."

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
  /** Extra content under the explanation, on the first step (choices, a list). */
  children?: ReactNode
}

/**
 * The one confirmation for destructive actions, in two steps. First it
 * explains the consequence and, when `confirmName` is set, asks for the name;
 * "Enviar código" is what e-mails the 6-digit code, so nothing is sent before
 * the person has decided. Then it asks for that code. Not auto-submitted on
 * the last digit, because the action cannot be undone.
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
        // The name field comes first when asked for; otherwise the default.
        initialFocus={() => nameRef.current}
        className="sm:max-w-md"
      >
        <LazyMotion features={domAnimation} strict>
          <ConfirmBody
            {...rest}
            pending={pending}
            setPending={setPending}
            nameRef={nameRef}
            codeRef={codeRef}
            close={() => onOpenChange(false)}
          />
        </LazyMotion>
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
  const [step, setStep] = useState<Step>("intro")
  const [direction, setDirection] = useState<StepDirection>(1)
  const [code, setCode] = useState("")
  const [name, setName] = useState("")
  const [cooldown, setCooldown] = useState<number | undefined>(undefined)
  const [rejected, setRejected] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const sending = sender.isPending
  const nameOk = !confirmName || name.trim() === confirmName.expected.trim()
  const ready = code.length === CONFIRMATION_CODE_LENGTH && !pending

  function go(next: Step, dir: StepDirection) {
    setDirection(dir)
    setStep(next)
    // Focus follows the step once its pane is on screen.
    requestAnimationFrame(() =>
      (next === "code" ? codeRef : nameRef).current?.focus()
    )
  }

  async function sendCode() {
    if (!nameOk || sending) return

    setSendError(null)

    try {
      const result = await sender.mutateAsync({ action })
      setCooldown(result.cooldownSeconds)
      setNotice(null)
      go("code", 1)
    } catch (failure) {
      // A code sent a moment ago is still valid: carry on with that one.
      if (isApiError(failure) && failure.code === "COOLDOWN") {
        setCooldown(failure.retryAfter)
        setNotice(RECENT_CODE_NOTICE)
        go("code", 1)
        return
      }
      setSendError(
        apiErrorMessage(
          failure,
          "Não foi possível enviar o código. Tente novamente."
        )
      )
    }
  }

  async function resend(): Promise<ResendOutcome> {
    try {
      const result = await sender.mutateAsync({ action })
      setError(null)
      setRejected(false)
      setCode("")
      setNotice("Enviamos um novo código.")
      codeRef.current?.focus()
      return { sent: true, cooldownSeconds: result.cooldownSeconds }
    } catch (failure) {
      if (isApiError(failure) && failure.code === "COOLDOWN") {
        setNotice(RECENT_CODE_NOTICE)
        return {
          sent: false,
          rateLimited: true,
          retryAfter: failure.retryAfter,
          message: RECENT_CODE_NOTICE,
        }
      }
      const message = apiErrorMessage(
        failure,
        "Não foi possível reenviar o código. Tente novamente."
      )
      setError(message)
      return { sent: false, rateLimited: false, message }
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
      // Reset before closing: the dialog's state outlives it when the caller
      // keeps it mounted, and a stuck `pending` would lock the next opening.
      setPending(false)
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

  function back() {
    setCode("")
    setRejected(false)
    setError(null)
    setNotice(null)
    go("intro", -1)
  }

  const statusId = "confirm-code-status"

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (step === "intro") void sendCode()
        else void confirm()
      }}
      className="grid gap-6"
    >
      <AnimatedHeight>
        <StepTransition stepKey={step} direction={direction}>
          {step === "intro" ? (
            <div className="grid gap-5">
              <DialogHeader>
                <DialogTitle className="text-base leading-snug text-balance">
                  {title}
                </DialogTitle>
                <DialogDescription className="text-pretty">
                  {description}
                </DialogDescription>
              </DialogHeader>

              {children}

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
                    disabled={sending}
                    autoComplete="off"
                    placeholder={confirmName.expected}
                    onChange={(event) => setName(event.target.value)}
                    className="h-11 rounded-lg px-3.5 max-md:text-base"
                  />
                </Field>
              ) : null}

              {sendError ? (
                <p role="alert" className="text-sm text-destructive">
                  {sendError}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="grid gap-5">
              <DialogHeader>
                <DialogTitle className="text-base leading-snug text-balance">
                  {title}
                </DialogTitle>
                <DialogDescription className="text-pretty">
                  Digite o código de {CONFIRMATION_CODE_LENGTH} dígitos que
                  enviamos para{" "}
                  <strong className="font-medium [overflow-wrap:anywhere] text-foreground">
                    {user?.email ?? "o seu e-mail"}
                  </strong>
                  .
                </DialogDescription>
              </DialogHeader>

              <Field className="gap-3">
                <FieldLabel htmlFor="confirm-code" className="sr-only">
                  Código de {CONFIRMATION_CODE_LENGTH} dígitos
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
                  notice={notice}
                  error={error ? { message: error } : undefined}
                />
                <div className="flex justify-center">
                  <ResendCodeButton
                    onResend={resend}
                    initialSeconds={cooldown}
                    disabled={pending}
                  />
                </div>
              </Field>
            </div>
          )}
        </StepTransition>
      </AnimatedHeight>

      <DialogFooter>
        <Button
          key={`secondary-${step}`}
          type="button"
          variant="outline"
          size="lg"
          className="h-11 rounded-lg sm:h-10"
          disabled={pending || sending}
          onClick={step === "intro" ? close : back}
        >
          {step === "intro" ? "Cancelar" : "Voltar"}
        </Button>
        {step === "intro" ? (
          <Button
            key="send"
            type="submit"
            size="lg"
            className="h-11 rounded-lg sm:h-10"
            disabled={!nameOk || sending}
            aria-busy={sending || undefined}
          >
            {sending ? <Spinner role="presentation" aria-hidden /> : null}
            Enviar código
          </Button>
        ) : (
          <Button
            key="confirm"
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
        )}
      </DialogFooter>
    </form>
  )
}
