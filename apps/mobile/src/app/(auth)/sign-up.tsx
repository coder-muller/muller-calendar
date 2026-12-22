import { router, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import { signUpSchema } from "web/auth/credential-schemas"

import { Button } from "@/components/button"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { AuthScreen } from "@/features/auth/auth-screen"
import { CodeStep } from "@/features/auth/code-step"
import { finishSignIn } from "@/features/auth/finish"
import { PasswordRules } from "@/features/auth/password-rules"
import { useAuthAction } from "@/features/auth/use-auth-action"
import { authClient } from "@/lib/auth"

type Fields = { name: string; email: string; password: string }
type Errors = Partial<Record<keyof Fields, string>>

/** Name, e-mail and password; then the 6-digit code that verifies the e-mail. */
export default function SignUp() {
  const params = useLocalSearchParams<{ email?: string }>()
  const [step, setStep] = useState<"form" | "verify">("form")
  const [fields, setFields] = useState<Fields>({
    name: "",
    email: params.email ?? "",
    password: "",
  })
  const [errors, setErrors] = useState<Errors>({})
  const action = useAuthAction()

  function set(key: keyof Fields, value: string) {
    setFields((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
    action.setError(undefined)
  }

  async function submit() {
    const parsed = signUpSchema.safeParse(fields)
    if (!parsed.success) {
      const next: Errors = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0]
        if (key === "name" || key === "email" || key === "password") {
          next[key] ??= issue.message
        }
      }
      setErrors(next)
      return
    }
    const result = await action.run(
      () => authClient.signUp.email(parsed.data),
      "Não foi possível criar a conta. Tente novamente."
    )
    if (result.ok) {
      setFields((current) => ({ ...current, email: parsed.data.email }))
      setStep("verify")
    }
  }

  if (step === "verify") {
    return (
      <AuthScreen
        stepKey="verify"
        title="Confirme seu e-mail"
        subtitle={
          <Txt variant="callout" tone="muted">
            Enviamos um código de 6 dígitos para{" "}
            <Txt variant="callout">{fields.email}</Txt>.
          </Txt>
        }
      >
        <CodeStep
          submit={(otp) =>
            authClient.emailOtp.verifyEmail({ email: fields.email, otp })
          }
          resend={() =>
            authClient.emailOtp.sendVerificationOtp({
              email: fields.email,
              type: "email-verification",
            })
          }
          onSuccess={finishSignIn}
        />
      </AuthScreen>
    )
  }

  return (
    <AuthScreen
      stepKey="form"
      title="Criar conta"
      subtitle="Seu calendário, com quem trabalha com você."
      footer={
        <Button variant="ghost" size="sm" onPress={() => router.back()}>
          Já tenho conta
        </Button>
      }
    >
      <View style={styles.form}>
        <TextField
          label="Nome"
          value={fields.name}
          onChangeText={(text) => set("name", text)}
          textContentType="name"
          autoComplete="name"
          autoFocus
          returnKeyType="next"
          error={errors.name}
        />
        <TextField
          label="E-mail"
          value={fields.email}
          onChangeText={(text) => set("email", text)}
          keyboardType="email-address"
          textContentType="username"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          error={errors.email}
        />
        <TextField
          label="Senha"
          value={fields.password}
          onChangeText={(text) => set("password", text)}
          secureTextEntry
          textContentType="newPassword"
          autoComplete="new-password"
          passwordRules="minlength: 8; required: upper; required: digit;"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
          error={errors.password ?? action.error}
        />
        <PasswordRules password={fields.password} />
        <Button pending={action.pending} onPress={() => void submit()}>
          Criar conta
        </Button>
      </View>
    </AuthScreen>
  )
}

const styles = StyleSheet.create({
  form: { gap: 14 },
})
