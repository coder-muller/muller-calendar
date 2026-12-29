import { CONFIRMATION_CODE_LENGTH } from "api/spaces-shared"
import * as Haptics from "expo-haptics"
import { useEffect, useState, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { Button } from "@/components/button"
import { OtpField } from "@/components/otp-field"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { errorMessage, isApiError } from "@/lib/api"
import { authClient } from "@/lib/auth"

import { useConfirmationCode, type ConfirmationAction } from "./api"

const RECENT_CODE_NOTICE = "Enviamos um código há pouco. Use o mais recente."
const FAILED = "Não foi possível concluir. Tente novamente."

type Props = {
  /** Which e-mail the server sends: it also scopes the code to this action. */
  action: ConfirmationAction
  /** Names the action and its object: "Excluir o espaço Casa?". */
  title: string
  /** The consequence, in plain words. */
  description: string
  /** Verb plus object: "Excluir espaço". */
  confirmLabel: string
  /** Asks to type this first (a space's name, or the account's e-mail). */
  confirmName?: { expected: string; label: string; email?: boolean }
  /** Choices or a summary under the explanation, on the first step. */
  children?: ReactNode
  /**
   * Runs with the typed code (and name). Throw to stay and show why;
   * `INVALID_CODE` clears the boxes for a new try.
   */
  onConfirm: (input: { code: string; confirmName: string }) => Promise<unknown>
  /** After `onConfirm` resolves. */
  onDone: () => void
}

/**
 * The confirmation for destructive actions, the e-mailed-code path of the
 * web's dialog: explain, optionally type the name, then "Enviar código" (so
 * nothing is e-mailed before the person decided) and type the 6 digits. The
 * code is never submitted on the last digit: the action cannot be undone.
 */
export function CodeConfirm({
  action,
  title,
  description,
  confirmLabel,
  confirmName,
  children,
  onConfirm,
  onDone,
}: Props) {
  const { data: session } = authClient.useSession()
  const sender = useConfirmationCode()
  const [step, setStep] = useState<"intro" | "code">("intro")
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [cooldown, setCooldown] = useState(0)
  const [pending, setPending] = useState(false)
  const [sendError, setSendError] = useState<string>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const typed = confirmName?.email ? name.trim().toLowerCase() : name.trim()
  const expected = confirmName?.email
    ? confirmName.expected.toLowerCase()
    : confirmName?.expected
  const nameOk = !confirmName || typed === expected
  const ready = code.length === CONFIRMATION_CODE_LENGTH && !pending

  async function send({ again }: { again: boolean }) {
    setSendError(undefined)
    setError(undefined)
    try {
      const result = await sender.mutateAsync({ action })
      setCooldown(result.cooldownSeconds)
      setNotice(again ? "Enviamos um novo código." : undefined)
      setCode("")
      setStep("code")
    } catch (failure) {
      // A code sent a moment ago is still valid: carry on with that one.
      if (isApiError(failure) && failure.code === "COOLDOWN") {
        setCooldown(failure.retryAfter ?? 60)
        setNotice(RECENT_CODE_NOTICE)
        setStep("code")
        return
      }
      const message = errorMessage(
        failure,
        again
          ? "Não foi possível reenviar o código. Tente novamente."
          : "Não foi possível enviar o código. Tente novamente."
      )
      if (again) setError(message)
      else setSendError(message)
    }
  }

  async function confirm() {
    if (!ready) return
    setPending(true)
    setError(undefined)
    setNotice(undefined)
    try {
      await onConfirm({ code, confirmName: name.trim() })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      onDone()
    } catch (failure) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      if (isApiError(failure) && failure.code === "INVALID_CODE") setCode("")
      setError(errorMessage(failure, FAILED))
    } finally {
      setPending(false)
    }
  }

  if (step === "intro") {
    return (
      <View style={styles.wrap}>
        <View style={styles.head}>
          <Txt variant="title" accessibilityRole="header">
            {title}
          </Txt>
          <Txt tone="muted">{description}</Txt>
        </View>
        {children}
        {confirmName ? (
          <TextField
            label={confirmName.label}
            value={name}
            onChangeText={setName}
            placeholder={confirmName.expected}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            keyboardType={confirmName.email ? "email-address" : "default"}
            editable={!sender.isPending}
          />
        ) : null}
        {sendError ? (
          <Txt variant="footnote" tone="destructive" accessibilityRole="alert">
            {sendError}
          </Txt>
        ) : null}
        <Button
          pending={sender.isPending}
          disabled={!nameOk}
          onPress={() => void send({ again: false })}
        >
          Enviar código
        </Button>
      </View>
    )
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Txt variant="title" accessibilityRole="header">
          {title}
        </Txt>
        <Txt tone="muted">
          Digite o código de {CONFIRMATION_CODE_LENGTH} dígitos que enviamos
          para {session?.user.email ?? "o seu e-mail"}.
        </Txt>
      </View>
      <OtpField
        value={code}
        onChange={(value) => {
          setCode(value)
          setError(undefined)
          setNotice(undefined)
        }}
        // Never on the last digit: this cannot be undone.
        onComplete={() => undefined}
        error={error}
        disabled={pending}
      />
      {notice ? (
        <Txt variant="footnote" tone="muted" style={styles.center}>
          {notice}
        </Txt>
      ) : null}
      <Button
        variant="destructive"
        pending={pending}
        disabled={code.length !== CONFIRMATION_CODE_LENGTH}
        onPress={() => void confirm()}
      >
        {confirmLabel}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        pending={sender.isPending}
        disabled={cooldown > 0 || pending}
        onPress={() => void send({ again: true })}
      >
        {cooldown > 0 ? `Reenviar código em ${cooldown} s` : "Reenviar código"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onPress={() => {
          setCode("")
          setError(undefined)
          setNotice(undefined)
          setStep("intro")
        }}
      >
        Voltar
      </Button>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 20 },
  head: { gap: 8 },
  center: { textAlign: "center" },
})
