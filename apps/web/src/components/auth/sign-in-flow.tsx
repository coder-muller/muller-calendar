import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { getRouteApi } from "@tanstack/react-router"
import { useForm } from "react-hook-form"
import type { z } from "zod"

import { FieldGroup } from "@workspace/ui/components/field"

import { AuthDivider } from "@/components/auth/auth-divider"
import { AuthLink, AuthTextButton } from "@/components/auth/auth-link"
import { AuthEmail } from "@/components/auth/auth-shell"
import { AuthStage } from "@/components/auth/auth-stage"
import { CodeEntry } from "@/components/auth/code-entry"
import { runResend } from "@/components/auth/run-resend"
import type { StepDirection } from "@/components/auth/step-transition"
import { OutlineButton, SubmitButton } from "@/components/auth/submit-button"
import { TextField } from "@/components/auth/text-field"
import { useFinishSignIn } from "@/components/auth/use-finish-sign-in"
import { useFocusFirstField } from "@/components/auth/use-focus-first-field"
import {
  VerifyCodeStep,
  verifyHeading,
} from "@/components/auth/verify-code-step"
import { authClient } from "@/lib/auth/client"
import {
  emailStepSchema,
  signInPasswordSchema,
} from "@/lib/auth/credential-schemas"
import { authErrorMessage, NETWORK_ERROR } from "@/lib/auth/error-messages"
import { siteName } from "@/lib/site"

type Step = "email" | "password" | "code" | "verify"

const authRoute = getRouteApi("/_auth")

/**
 * Email first, for any email: the password step never says whether the
 * account exists, and the code step says "se houver uma conta". The step
 * lives in state, so the browser's back button leaves the page as usual.
 */
export function SignInFlow() {
  const { email: initialEmail } = authRoute.useSearch()
  const [step, setStep] = useState<Step>("email")
  const [direction, setDirection] = useState<StepDirection>(1)
  const [email, setEmail] = useState(initialEmail ?? "")

  function go(target: Step, dir: StepDirection) {
    setDirection(dir)
    setStep(target)
  }

  const heading = {
    email: {
      title: `Entre no ${siteName}`,
      description: "Use seu e-mail para continuar.",
    },
    password: { title: "Digite sua senha", description: undefined },
    verify: verifyHeading(email),
    code: {
      title: "Confira seu e-mail",
      description: (
        <>
          Se houver uma conta com <AuthEmail>{email}</AuthEmail>, você receberá
          um código em instantes.
        </>
      ),
    },
  }[step]

  return (
    <AuthStage
      stepKey={step}
      direction={direction}
      mark={step === "code" || step === "verify" ? "mail" : "logo"}
      title={heading.title}
      description={heading.description}
    >
      {step === "email" ? (
        <EmailStep
          email={email}
          onContinue={(value) => {
            setEmail(value)
            go("password", 1)
          }}
        />
      ) : step === "password" ? (
        <PasswordStep
          email={email}
          onChangeEmail={() => go("email", -1)}
          onCodeSent={() => go("code", 1)}
          onUnverified={() => go("verify", 1)}
        />
      ) : step === "verify" ? (
        <VerifyCodeStep
          email={email}
          footer={
            <AuthTextButton onClick={() => go("email", -1)}>
              Usar outro e-mail
            </AuthTextButton>
          }
        />
      ) : (
        <CodeStep email={email} onChangeEmail={() => go("email", -1)} />
      )}
    </AuthStage>
  )
}

function EmailStep({
  email,
  onContinue,
}: {
  email: string
  onContinue: (email: string) => void
}) {
  const next = authRoute.useSearch({ select: (search) => search.next })
  const form = useForm<
    z.input<typeof emailStepSchema>,
    unknown,
    z.output<typeof emailStepSchema>
  >({
    resolver: zodResolver(emailStepSchema),
    defaultValues: { email },
  })
  const { errors } = form.formState

  useFocusFirstField(() => form.setFocus("email"), { touchSafe: true })

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={form.handleSubmit(({ email: value }) => onContinue(value))}
        noValidate
        className="flex flex-col gap-3"
      >
        <FieldGroup className="gap-3">
          <TextField
            id="sign-in-email"
            label="E-mail"
            hideLabel
            type="email"
            placeholder="nome@exemplo.com"
            autoComplete="username"
            inputMode="email"
            error={errors.email}
            {...form.register("email")}
          />
        </FieldGroup>
        <SubmitButton>Continuar</SubmitButton>
      </form>

      <p className="pt-2 text-center text-sm text-muted-foreground">
        Novo por aqui?{" "}
        <AuthLink
          to="/sign-up"
          search={{ next }}
          className="font-medium text-foreground"
        >
          Criar conta
        </AuthLink>
      </p>
    </div>
  )
}

function PasswordStep({
  email,
  onChangeEmail,
  onCodeSent,
  onUnverified,
}: {
  email: string
  onChangeEmail: () => void
  onCodeSent: () => void
  onUnverified: () => void
}) {
  const next = authRoute.useSearch({ select: (search) => search.next })
  const finish = useFinishSignIn()
  const [sendingCode, setSendingCode] = useState(false)
  const form = useForm<
    z.input<typeof signInPasswordSchema>,
    unknown,
    z.output<typeof signInPasswordSchema>
  >({
    resolver: zodResolver(signInPasswordSchema),
    defaultValues: { password: "" },
  })
  const { errors, isSubmitting } = form.formState

  useFocusFirstField(() => form.setFocus("password"))

  async function onSubmit({ password }: z.output<typeof signInPasswordSchema>) {
    let signedIn = false

    try {
      const { error } = await authClient.signIn.email({ email, password })

      if (!error) {
        signedIn = true
      } else if (error.code === "EMAIL_NOT_VERIFIED") {
        // The server already sent a fresh code for this unverified account:
        // show the code step right here.
        onUnverified()
        return
      } else {
        form.setError("root", {
          message: authErrorMessage(
            error,
            "Não foi possível entrar. Tente novamente."
          ),
        })
      }
    } catch {
      form.setError("root", { message: NETWORK_ERROR })
    }

    // Outside the try: a failed navigation is not a failed sign-in.
    if (signedIn) {
      await finish()
      return
    }

    form.setFocus("password")
  }

  async function sendCode() {
    setSendingCode(true)
    form.clearErrors()

    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "sign-in",
      })

      if (!error) {
        onCodeSent()
        return
      }

      form.setError("root", {
        message: authErrorMessage(
          error,
          "Não foi possível enviar o código. Tente novamente."
        ),
      })
    } catch {
      form.setError("root", { message: NETWORK_ERROR })
    }

    setSendingCode(false)
  }

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      noValidate
      className="flex flex-col gap-4"
    >
      {/* Lets a password manager pair the password with this email. */}
      <input
        type="email"
        name="username"
        autoComplete="username"
        value={email}
        readOnly
        tabIndex={-1}
        aria-hidden
        className="sr-only"
      />

      <div className="flex h-11 items-center justify-between gap-3 rounded-lg border border-border bg-card pr-3.5 pl-3.5">
        <span className="min-w-0 truncate text-sm text-foreground">
          {email}
        </span>
        <AuthTextButton
          onClick={onChangeEmail}
          disabled={isSubmitting || sendingCode}
          className="shrink-0 font-medium text-foreground"
        >
          Trocar
        </AuthTextButton>
      </div>

      <FieldGroup className="gap-2">
        <TextField
          id="sign-in-password"
          label="Senha"
          password
          autoComplete="current-password"
          error={errors.password ?? errors.root}
          labelAction={
            <AuthLink
              to="/forgot-password"
              search={{ email, next }}
              className="text-xs"
            >
              Esqueci a senha
            </AuthLink>
          }
          {...form.register("password")}
        />
      </FieldGroup>

      <div className="flex flex-col gap-4">
        <SubmitButton pending={isSubmitting} disabled={sendingCode}>
          Entrar
        </SubmitButton>
        <AuthDivider />
        <OutlineButton
          pending={sendingCode}
          disabled={isSubmitting}
          onClick={sendCode}
        >
          Receber um código por e-mail
        </OutlineButton>
      </div>
    </form>
  )
}

function CodeStep({
  email,
  onChangeEmail,
}: {
  email: string
  onChangeEmail: () => void
}) {
  const finish = useFinishSignIn()

  return (
    <div className="flex flex-col items-center gap-5">
      <CodeEntry
        id="sign-in-code"
        submit={(otp) => authClient.signIn.emailOtp({ email, otp })}
        onSuccess={finish}
        onResend={() =>
          runResend(() =>
            authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" })
          )
        }
      />
      <AuthTextButton onClick={onChangeEmail}>Usar outro e-mail</AuthTextButton>
    </div>
  )
}
