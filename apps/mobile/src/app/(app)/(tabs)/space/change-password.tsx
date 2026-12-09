import * as Haptics from "expo-haptics"
import { router } from "expo-router"
import { useRef, useState } from "react"
import { Alert, type TextInputInstance } from "react-native"
import { newPasswordStepSchema } from "web/auth/credential-schemas"

import { Button } from "@/components/button"
import { ListRow, ListSection } from "@/components/grouped-list"
import { NativeSwitch } from "@/components/native-switch"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { useChangePassword } from "@/features/account/api"
import { PasswordRules } from "@/features/auth/password-rules"
import { SheetFrame } from "@/features/space-settings/sheet"
import { errorMessage, isApiError } from "@/lib/api"

const FALLBACK = "Não foi possível alterar a senha. Tente novamente."

/** The current password, a new one under the sign-up rules, and whether to sign out elsewhere. */
export default function ChangePassword() {
  const change = useChangePassword()
  const newRef = useRef<TextInputInstance>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true)
  const [currentError, setCurrentError] = useState<string>()
  const [newError, setNewError] = useState<string>()
  const [formError, setFormError] = useState<string>()

  function submit() {
    setFormError(undefined)
    if (currentPassword.length === 0) {
      setCurrentError("Informe a senha atual")
      return
    }
    const rule = newPasswordStepSchema.shape.password.safeParse(newPassword)
    if (!rule.success) {
      setNewError(rule.error.issues[0]?.message ?? "Informe uma senha")
      newRef.current?.focus()
      return
    }
    change.mutate(
      { currentPassword, newPassword, revokeOtherSessions },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success
          )
          router.back()
          Alert.alert(
            "Senha alterada",
            revokeOtherSessions
              ? "Os outros dispositivos foram desconectados."
              : undefined
          )
        },
        onError: (failure) => {
          const code = isApiError(failure) ? failure.code : ""
          const message = errorMessage(failure, FALLBACK)
          if (code === "INVALID_PASSWORD") {
            setCurrentPassword("")
            setCurrentError(message)
          } else if (code.startsWith("PASSWORD_")) {
            setNewError(message)
          } else {
            setFormError(message)
          }
        },
      }
    )
  }

  return (
    <SheetFrame title="Alterar senha" scroll busy={change.isPending}>
      <Txt tone="muted">Informe a senha atual e escolha uma nova.</Txt>
      <TextField
        label="Senha atual"
        value={currentPassword}
        onChangeText={(text) => {
          setCurrentPassword(text)
          setCurrentError(undefined)
        }}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        autoFocus
        returnKeyType="next"
        onSubmitEditing={() => newRef.current?.focus()}
        editable={!change.isPending}
        error={currentError}
      />
      <TextField
        ref={newRef}
        label="Nova senha"
        value={newPassword}
        onChangeText={(text) => {
          setNewPassword(text)
          setNewError(undefined)
        }}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        passwordRules="minlength: 8; required: upper; required: digit;"
        returnKeyType="done"
        onSubmitEditing={submit}
        editable={!change.isPending}
        error={newError}
      />
      <PasswordRules password={newPassword} />
      <ListSection>
        <ListRow
          title="Sair dos outros dispositivos"
          trailing={
            <NativeSwitch
              value={revokeOtherSessions}
              label="Sair dos outros dispositivos"
              disabled={change.isPending}
              onValueChange={setRevokeOtherSessions}
            />
          }
        />
      </ListSection>
      {formError ? (
        <Txt variant="footnote" tone="destructive" accessibilityRole="alert">
          {formError}
        </Txt>
      ) : null}
      <Button pending={change.isPending} onPress={submit}>
        Alterar senha
      </Button>
    </SheetFrame>
  )
}
