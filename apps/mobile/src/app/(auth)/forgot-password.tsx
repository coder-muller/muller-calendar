import { OTP_LENGTH } from "api/auth-constants"
import { router, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import {
  emailStepSchema,
  newPasswordStepSchema,
} from "web/auth/credential-schemas"

import { Button } from "@/components/button"
import { OtpField } from "@/components/otp-field"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { AuthScreen } from "@/features/auth/auth-screen"
import { PasswordRules } from "@/features/auth/password-rules"
import { useAuthAction } from "@/features/auth/use-auth-action"
import { authClient } from "@/lib/auth"

type Step = "email" | "code" | "password" | "done"

/**
 * E-mail → 6-digit code → new password. The code is only checked together
 * with the new password (the reset call), so a typo shows on the last step
 * and takes the person back to the code.
 */
export default function ForgotPassword() {
  const params = useLocalSearchParams<{ email?: string }>()
  const [step, setStep] = useState<Step>("email")
  const [email, setEmail] = useState(params.email ?? "")
  const [emailError, setEmailError] = useState<string>()
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [passwordError, setPasswordError] = useState<string>()
  const send = useAuthAction()
  const reset = useAuthAction()

  async function sendCode() {
    const parsed = emailStepSchema.safeParse({ email })
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message)
      return
    }
    setEmail(parsed.data.email)
    const result = await send.run(
      () =>
        authClient.emailOtp.sendVerificationOtp({
          email: parsed.data.email,
          type: "forget-password",
        }),
      "Não foi possível enviar o código. Tente novamente."
    )
    if (result.ok) setStep("code")
  }

  async function savePassword() {
    const parsed = newPasswordStepSchema.safeParse({ password })
    if (!parsed.success) {
      setPasswordError(parsed.error.issues[0]?.message)
      return
    }
    const result = await reset.run(
      () =>
        authClient.emailOtp.resetPassword({
          email,
          otp: code,
          password: parsed.data.password,
        }),
      "Não foi possível trocar a senha. Tente novamente."
    )
    if (result.ok) {
      setStep("done")
      return
    }
    if (result.code === "INVALID_OTP") {
      setCode("")
      setStep("code")
    }
  }

  if (step === "email") {
    return (
      <AuthScreen
        stepKey="email"
        title="Recuperar senha"
        subtitle="Enviaremos um código para você criar uma nova senha."
        footer={
          <Button variant="ghost" size="sm" onPress={() => router.back()}>
            Voltar para entrar
          </Button>
        }
      >
        <View style={styles.form}>
          <TextField
            label="E-mail"
            hideLabel
            value={email}
            onChangeText={(text) => {
              setEmail(text)
              setEmailError(undefined)
            }}
            placeholder="nome@exemplo.com"
            keyboardType="email-address"
            textContentType="username"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            returnKeyType="send"
            onSubmitEditing={() => void sendCode()}
            error={emailError ?? send.error}
          />
          <Button pending={send.pending} onPress={() => void sendCode()}>
            Enviar código
          </Button>
        </View>
      </AuthScreen>
    )
  }

  if (step === "code") {
    return (
      <AuthScreen
        stepKey="code"
        title="Digite o código"
        subtitle={
          <Txt variant="callout" tone="muted">
            Enviamos um código de 6 dígitos para{" "}
            <Txt variant="callout">{email}</Txt>.
          </Txt>
        }
      >
        <View style={styles.form}>
          <OtpField
            value={code}
            onChange={setCode}
            onComplete={() => setStep("password")}
            error={reset.error}
          />
          <Button
            disabled={code.length !== OTP_LENGTH}
            onPress={() => setStep("password")}
          >
            Continuar
          </Button>
        </View>
      </AuthScreen>
    )
  }

  if (step === "password") {
    return (
      <AuthScreen stepKey="password" title="Nova senha">
        <View style={styles.form}>
          <TextField
            label="Nova senha"
            value={password}
            onChangeText={(text) => {
              setPassword(text)
              setPasswordError(undefined)
              reset.setError(undefined)
            }}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
            passwordRules="minlength: 8; required: upper; required: digit;"
            autoFocus
            returnKeyType="go"
            onSubmitEditing={() => void savePassword()}
            error={passwordError ?? reset.error}
          />
          <PasswordRules password={password} />
          <Button pending={reset.pending} onPress={() => void savePassword()}>
            Salvar senha
          </Button>
        </View>
      </AuthScreen>
    )
  }

  return (
    <AuthScreen
      stepKey="done"
      title="Senha trocada"
      subtitle="Entre com a nova senha. Suas outras sessões foram encerradas."
    >
      <Button
        onPress={() =>
          router.replace({ pathname: "/sign-in", params: { email } })
        }
      >
        Entrar
      </Button>
    </AuthScreen>
  )
}

const styles = StyleSheet.create({
  form: { gap: 14 },
})
