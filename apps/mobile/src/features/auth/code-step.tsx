import { OTP_LENGTH, OTP_RESEND_COOLDOWN_SECONDS } from "api/auth-constants"
import * as Haptics from "expo-haptics"
import { useEffect, useState } from "react"
import { StyleSheet, View } from "react-native"

import { Button } from "@/components/button"
import { OtpField } from "@/components/otp-field"
import { Txt } from "@/components/txt"

import { useAuthAction } from "./use-auth-action"

type AuthCall = () => Promise<{
  error: { code?: string | undefined; status: number } | null
}>

const RESEND_COOLDOWN_S = OTP_RESEND_COOLDOWN_SECONDS

/**
 * Six digits, submitted as soon as the last one is in. A wrong code clears
 * the boxes (with an error haptic) so the next attempt starts clean. Resend
 * waits out the server's own cooldown.
 */
export function CodeStep({
  submit,
  resend,
  onSuccess,
}: {
  submit: (otp: string) => ReturnType<AuthCall>
  resend: AuthCall
  onSuccess: () => void | Promise<void>
}) {
  const [code, setCode] = useState("")
  const verify = useAuthAction()
  const again = useAuthAction()
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_S)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  async function check(otp: string) {
    if (verify.pending) return
    const result = await verify.run(
      () => submit(otp),
      "Não foi possível confirmar o código. Tente novamente."
    )
    if (result.ok) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      await onSuccess()
      return
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
    setCode("")
  }

  async function sendAgain() {
    const result = await again.run(
      resend,
      "Não foi possível enviar o código. Tente novamente."
    )
    if (result.ok) {
      setSent(true)
      setCooldown(RESEND_COOLDOWN_S)
    }
  }

  return (
    <View style={styles.wrap}>
      <OtpField
        value={code}
        onChange={(value) => {
          setCode(value)
          if (verify.error) verify.setError(undefined)
        }}
        onComplete={check}
        error={verify.error ?? again.error}
        disabled={verify.pending}
      />
      <Button
        pending={verify.pending}
        disabled={code.length !== OTP_LENGTH}
        onPress={() => void check(code)}
      >
        Confirmar
      </Button>
      <Button
        variant="ghost"
        size="sm"
        pending={again.pending}
        disabled={cooldown > 0}
        onPress={() => void sendAgain()}
      >
        {cooldown > 0
          ? `Reenviar código em ${cooldown} s`
          : sent
            ? "Enviar outro código"
            : "Reenviar código"}
      </Button>
      {sent && cooldown > 0 ? (
        <Txt variant="footnote" tone="muted" style={styles.center}>
          Enviamos um novo código.
        </Txt>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  center: { textAlign: "center" },
})
