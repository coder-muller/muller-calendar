import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { LazyMotion, domAnimation } from "motion/react"
import { useForm } from "react-hook-form"
import type { z } from "zod"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"

import { toAuthResult } from "@/components/account/auth-result"
import { newEmailSchema } from "@/components/account/schemas"
import { CodeEntry } from "@/components/auth/code-entry"
import { runResend } from "@/components/auth/run-resend"
import { SubmitButton } from "@/components/auth/submit-button"
import {
  AnimatedHeight,
  StepTransition,
  type StepDirection,
} from "@/components/auth/step-transition"
import { FormError, TextField } from "@/components/auth/text-field"
import { useFocusFirstField } from "@/components/auth/use-focus-first-field"
import { useChangeEmail, useRequestEmailChange } from "@/lib/account/mutations"
import { apiErrorMessage } from "@/lib/api"
import { toast } from "@/lib/toast"

type Step = "email" | "code"

export function ChangeEmailDialog({
  open,
  onOpenChange,
  currentEmail,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentEmail: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <LazyMotion features={domAnimation} strict>
          <ChangeEmailBody
            currentEmail={currentEmail}
            close={() => onOpenChange(false)}
          />
        </LazyMotion>
      </DialogContent>
    </Dialog>
  )
}

function ChangeEmailBody({
  currentEmail,
  close,
}: {
  currentEmail: string
  close: () => void
}) {
  const [step, setStep] = useState<Step>("email")
  const [direction, setDirection] = useState<StepDirection>(1)
  const [newEmail, setNewEmail] = useState("")
  const request = useRequestEmailChange()
  const change = useChangeEmail()

  function go(next: Step, dir: StepDirection) {
    setDirection(dir)
    setStep(next)
  }

  return (
    <AnimatedHeight>
      <StepTransition stepKey={step} direction={direction}>
        {step === "email" ? (
          <EmailStep
            currentEmail={currentEmail}
            initialEmail={newEmail}
            sendCode={(email) => request.mutateAsync({ newEmail: email })}
            onSent={(email) => {
              setNewEmail(email)
              go("code", 1)
            }}
            close={close}
          />
        ) : (
          <div className="grid gap-6">
            <DialogHeader>
              <DialogTitle className="text-base">
                Confirme o novo e-mail
              </DialogTitle>
              <DialogDescription className="text-pretty">
                Enviamos um código de 6 dígitos para{" "}
                <span className="font-medium [overflow-wrap:anywhere] text-foreground">
                  {newEmail}
                </span>
                . Seu e-mail só muda depois de confirmar.
              </DialogDescription>
            </DialogHeader>
            <CodeEntry
              id="change-email-code"
              submit={(code) =>
                toAuthResult(change.mutateAsync({ newEmail, code }))
              }
              onSuccess={() => {
                close()
                toast.success("E-mail alterado.")
              }}
              onResend={() =>
                runResend(() => toAuthResult(request.mutateAsync({ newEmail })))
              }
            />
            <DialogFooter className="sm:justify-start">
              <Button
                type="button"
                variant="ghost"
                className="h-11 rounded-lg sm:h-9"
                onClick={() => go("email", -1)}
              >
                Usar outro e-mail
              </Button>
            </DialogFooter>
          </div>
        )}
      </StepTransition>
    </AnimatedHeight>
  )
}

function EmailStep({
  currentEmail,
  initialEmail,
  sendCode,
  onSent,
  close,
}: {
  currentEmail: string
  initialEmail: string
  sendCode: (email: string) => Promise<unknown>
  onSent: (email: string) => void
  close: () => void
}) {
  const form = useForm<
    z.input<typeof newEmailSchema>,
    unknown,
    z.output<typeof newEmailSchema>
  >({
    resolver: zodResolver(newEmailSchema),
    defaultValues: { email: initialEmail },
  })
  const { errors, isSubmitting } = form.formState

  useFocusFirstField(() => form.setFocus("email"))

  async function onSubmit({ email }: z.output<typeof newEmailSchema>) {
    if (email === currentEmail.toLowerCase()) {
      form.setError("email", { message: "Este já é o seu e-mail atual" })
      return
    }

    try {
      await sendCode(email)
      onSent(email)
    } catch (failure) {
      form.setError("root", {
        message: apiErrorMessage(
          failure,
          "Não foi possível enviar o código. Tente novamente."
        ),
      })
    }
  }

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="grid gap-6"
    >
      <DialogHeader>
        <DialogTitle className="text-base">Alterar e-mail</DialogTitle>
        <DialogDescription className="text-pretty">
          Vamos enviar um código para o novo endereço. Seu e-mail atual continua
          valendo até você confirmar.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-2">
        <TextField
          id="change-email-new"
          label="Novo e-mail"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="voce@exemplo.com"
          error={errors.email}
          {...form.register("email", {
            onChange: () => form.clearErrors(),
          })}
        />
        <FormError error={errors.root} />
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 rounded-lg sm:h-10"
          onClick={close}
        >
          Cancelar
        </Button>
        <SubmitButton pending={isSubmitting} className="sm:h-10 sm:w-auto">
          Enviar código
        </SubmitButton>
      </DialogFooter>
    </form>
  )
}
