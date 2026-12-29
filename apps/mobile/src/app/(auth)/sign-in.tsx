import { Link, useLocalSearchParams } from "expo-router"
import { useRef, useState } from "react"
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from "react-native"
import {
  emailStepSchema,
  signInPasswordSchema,
} from "web/auth/credential-schemas"

import { Button } from "@/components/button"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { AuthScreen } from "@/features/auth/auth-screen"
import { CodeStep } from "@/features/auth/code-step"
import { finishSignIn } from "@/features/auth/finish"
import { useAuthAction } from "@/features/auth/use-auth-action"
import { authClient } from "@/lib/auth"
import { radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

type Step = "email" | "password" | "code" | "verify"

const ORDER: Step[] = ["email", "password", "code", "verify"]

/** Email first; then password, a code by email, or (unverified) the verification code. */
export default function SignIn() {
  const params = useLocalSearchParams<{ email?: string }>()
  const [step, setStep] = useState<Step>("email")
  const [direction, setDirection] = useState<1 | -1>(1)
  const [email, setEmail] = useState(params.email ?? "")

  function go(next: Step) {
    setDirection(ORDER.indexOf(next) >= ORDER.indexOf(step) ? 1 : -1)
    setStep(next)
  }

  if (step === "email") {
    return (
      <AuthScreen
        stepKey="email"
        direction={direction}
        title="Entrar"
        subtitle="Use o e-mail da sua conta do Müller Calendar."
        footer={
          <Txt variant="subhead" tone="muted">
            Novo por aqui?{" "}
            <Link href={{ pathname: "/sign-up", params: { email } }} asChild>
              <Txt variant="subhead" style={styles.link} suppressHighlighting>
                Criar conta
              </Txt>
            </Link>
          </Txt>
        }
      >
        <EmailStep
          email={email}
          onContinue={(value) => {
            setEmail(value)
            go("password")
          }}
        />
      </AuthScreen>
    )
  }

  const changeEmail = () => go("email")

  if (step === "password") {
    return (
      <AuthScreen stepKey="password" direction={direction} title="Sua senha">
        <PasswordStep
          email={email}
          onChangeEmail={changeEmail}
          onCodeSent={() => go("code")}
          onUnverified={() => go("verify")}
        />
      </AuthScreen>
    )
  }

  return (
    <AuthScreen
      stepKey={step}
      direction={direction}
      title={step === "verify" ? "Confirme seu e-mail" : "Código de acesso"}
      subtitle={<SentTo email={email} />}
      footer={
        <Button variant="ghost" size="sm" onPress={changeEmail}>
          Usar outro e-mail
        </Button>
      }
    >
      {step === "verify" ? (
        <CodeStep
          submit={(otp) => authClient.emailOtp.verifyEmail({ email, otp })}
          resend={() =>
            authClient.emailOtp.sendVerificationOtp({
              email,
              type: "email-verification",
            })
          }
          onSuccess={finishSignIn}
        />
      ) : (
        <CodeStep
          submit={(otp) => authClient.signIn.emailOtp({ email, otp })}
          resend={() =>
            authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" })
          }
          onSuccess={finishSignIn}
        />
      )}
    </AuthScreen>
  )
}

function SentTo({ email }: { email: string }) {
  return (
    <Txt variant="callout" tone="muted">
      Enviamos um código de 6 dígitos para <Txt variant="callout">{email}</Txt>.
    </Txt>
  )
}

function EmailStep({
  email,
  onContinue,
}: {
  email: string
  onContinue: (email: string) => void
}) {
  const [value, setValue] = useState(email)
  const [error, setError] = useState<string>()

  function submit() {
    const parsed = emailStepSchema.safeParse({ email: value })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message)
      return
    }
    onContinue(parsed.data.email)
  }

  return (
    <View style={styles.form}>
      <TextField
        label="E-mail"
        hideLabel
        value={value}
        onChangeText={(text) => {
          setValue(text)
          if (error) setError(undefined)
        }}
        placeholder="nome@exemplo.com"
        keyboardType="email-address"
        textContentType="username"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="next"
        onSubmitEditing={submit}
        error={error}
      />
      <Button onPress={submit}>Continuar</Button>
    </View>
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
  const { colors } = useTheme()
  const [password, setPassword] = useState("")
  const [fieldError, setFieldError] = useState<string>()
  const signIn = useAuthAction()
  const code = useAuthAction()
  const input = useRef<TextInputInstance>(null)

  async function submit() {
    const parsed = signInPasswordSchema.safeParse({ password })
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message)
      return
    }
    const result = await signIn.run(
      () => authClient.signIn.email({ email, password }),
      "Não foi possível entrar. Tente novamente."
    )
    if (result.ok) {
      await finishSignIn()
      return
    }
    if (result.code === "EMAIL_NOT_VERIFIED") {
      // The server already sent a fresh verification code.
      onUnverified()
      return
    }
    input.current?.focus()
  }

  async function sendCode() {
    const result = await code.run(
      () => authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" }),
      "Não foi possível enviar o código. Tente novamente."
    )
    if (result.ok) onCodeSent()
  }

  const busy = signIn.pending || code.pending

  return (
    <View style={styles.form}>
      <View
        style={[
          styles.emailChip,
          { backgroundColor: colors.card, borderColor: colors.input },
        ]}
      >
        <Txt variant="subhead" numberOfLines={1} style={styles.flex}>
          {email}
        </Txt>
        <Pressable
          onPress={onChangeEmail}
          disabled={busy}
          hitSlop={12}
          accessibilityRole="button"
        >
          <Txt variant="subhead" style={styles.link}>
            Trocar
          </Txt>
        </Pressable>
      </View>
      {/* Lets the password manager pair the saved password with this e-mail. */}
      <TextInput
        value={email}
        textContentType="username"
        autoComplete="email"
        editable={false}
        style={styles.hidden}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
      <TextField
        ref={input}
        label="Senha"
        value={password}
        onChangeText={(text) => {
          setPassword(text)
          setFieldError(undefined)
          signIn.setError(undefined)
        }}
        secureTextEntry
        textContentType="password"
        autoComplete="current-password"
        autoFocus
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        error={fieldError ?? signIn.error}
        labelAction={
          <Link
            href={{ pathname: "/forgot-password", params: { email } }}
            asChild
          >
            <Pressable hitSlop={12} accessibilityRole="link">
              <Txt variant="footnote" style={styles.link}>
                Esqueci a senha
              </Txt>
            </Pressable>
          </Link>
        }
      />
      <Button
        pending={signIn.pending}
        disabled={code.pending}
        onPress={() => void submit()}
      >
        Entrar
      </Button>
      <Button
        variant="secondary"
        pending={code.pending}
        disabled={signIn.pending}
        onPress={() => void sendCode()}
      >
        Receber um código por e-mail
      </Button>
      {code.error ? (
        <Txt variant="footnote" tone="destructive" accessibilityRole="alert">
          {code.error}
        </Txt>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  flex: { flex: 1 },
  link: { textDecorationLine: "underline" },
  emailChip: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    borderWidth: 1,
  },
  hidden: { position: "absolute", width: 1, height: 1, opacity: 0 },
})
