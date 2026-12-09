import { MAX_INVITE_EMAILS, type AccessPresetKey } from "api/spaces-shared"
import * as Haptics from "expo-haptics"
import { router } from "expo-router"
import { SymbolView } from "expo-symbols"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import { emailStepSchema } from "web/auth/credential-schemas"

import { Button } from "@/components/button"
import { ListRow, ListSection } from "@/components/grouped-list"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import {
  holdsFullAccess,
  PRESET_HINT,
  PRESET_LABEL,
} from "@/features/space-settings/access"
import { useInviteMembers } from "@/features/space-settings/api"
import { SheetFrame } from "@/features/space-settings/sheet"
import { useCurrentSpace } from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"
import { useTheme } from "@/theme/use-theme"

type InviteStatus =
  | "invited"
  | "already_member"
  | "already_invited"
  | "invalid"
  | "failed"

const OUTCOME: Record<InviteStatus, { text: string; problem: boolean }> = {
  invited: { text: "Convite enviado", problem: false },
  already_member: { text: "Já faz parte do espaço", problem: false },
  already_invited: { text: "Já tem um convite pendente", problem: false },
  invalid: { text: "E-mail inválido", problem: true },
  failed: {
    text: "Não foi possível enviar agora. Reenvie depois em Membros.",
    problem: true,
  },
}

const PRESETS: readonly AccessPresetKey[] = ["basic", "full"]

const emailRule = emailStepSchema.shape.email

/** Splits what was typed or pasted into addresses: commas, spaces, new lines. */
function parseEmails(text: string): string[] {
  const seen = new Set<string>()
  for (const part of text.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase()
    if (email) seen.add(email)
  }
  return [...seen]
}

const isValidEmail = (email: string) => emailRule.safeParse(email).success

/**
 * Invites people by e-mail with a starting access (Básico or Acesso total);
 * anything finer is set once they join. Shows what happened to each address.
 */
export default function Invite() {
  const { colors } = useTheme()
  const current = useCurrentSpace()
  const invite = useInviteMembers()
  const [text, setText] = useState("")
  const [preset, setPreset] = useState<AccessPresetKey>("basic")
  const [fieldError, setFieldError] = useState<string>()
  const [results, setResults] = useState<
    { email: string; status: InviteStatus }[] | null
  >(null)

  const me = current.data?.me
  const canGiveFull = me ? holdsFullAccess(me) : false
  const emails = parseEmails(text)
  const count = emails.filter(isValidEmail).length

  function submit() {
    if (emails.length === 0) {
      setFieldError("Informe pelo menos um e-mail")
      return
    }
    if (emails.length > MAX_INVITE_EMAILS) {
      setFieldError(`Convide até ${MAX_INVITE_EMAILS} pessoas de cada vez`)
      return
    }
    const invalid = emails.filter((email) => !isValidEmail(email))
    if (invalid.length > 0) {
      setFieldError(
        `Corrija ou remova os e-mails inválidos: ${invalid.join(", ")}`
      )
      return
    }
    invite.mutate(
      { emails, preset },
      {
        onSuccess: (list) => {
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success
          )
          setResults(list)
        },
      }
    )
  }

  if (results) {
    const sent = results.filter((result) => result.status === "invited").length
    const invalid = results.filter((result) => result.status === "invalid")
    return (
      <SheetFrame title="Convites" scroll>
        <Txt tone="muted" accessibilityLiveRegion="polite">
          {sent === 0
            ? "Nenhum convite novo foi enviado."
            : sent === 1
              ? "1 convite enviado."
              : `${sent} convites enviados.`}
        </Txt>
        <ListSection>
          {results.map((result) => {
            const outcome = OUTCOME[result.status]
            return (
              <ListRow
                key={result.email}
                leading={
                  <SymbolView
                    name={
                      outcome.problem
                        ? "exclamationmark.triangle"
                        : result.status === "invited"
                          ? "checkmark.circle"
                          : "info.circle"
                    }
                    size={18}
                    tintColor={
                      outcome.problem
                        ? colors.destructive
                        : colors.mutedForeground
                    }
                  />
                }
                title={result.email}
                subtitle={outcome.text}
              />
            )
          })}
        </ListSection>
        <View style={styles.actions}>
          {invalid.length > 0 ? (
            <Button
              variant="secondary"
              onPress={() => {
                setText(invalid.map((result) => result.email).join("\n"))
                setResults(null)
              }}
            >
              Corrigir e-mails inválidos
            </Button>
          ) : null}
          <Button onPress={() => router.back()}>Concluir</Button>
        </View>
      </SheetFrame>
    )
  }

  return (
    <SheetFrame title="Convidar pessoas" scroll busy={invite.isPending}>
      <TextField
        label="E-mails"
        value={text}
        onChangeText={(value) => {
          setText(value)
          setFieldError(undefined)
          invite.reset()
        }}
        placeholder="nome@exemplo.com, outra@exemplo.com"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        multiline
        autoFocus
        editable={!invite.isPending}
        style={styles.emails}
        error={fieldError}
      />
      <ListSection
        title="Acesso inicial"
        footer="Dá para ajustar o acesso de cada pessoa depois que ela entrar."
      >
        {PRESETS.map((item) => {
          const locked = item === "full" && !canGiveFull
          return (
            <ListRow
              key={item}
              title={PRESET_LABEL[item]}
              subtitle={
                locked
                  ? "Só quem tem todo o acesso pode convidar assim."
                  : PRESET_HINT[item]
              }
              checked={preset === item}
              disabled={locked || invite.isPending}
              onPress={() => setPreset(item)}
            />
          )
        })}
      </ListSection>
      {invite.error ? (
        <Txt variant="footnote" tone="destructive" accessibilityRole="alert">
          {errorMessage(
            invite.error,
            "Não foi possível enviar os convites. Tente novamente."
          )}
        </Txt>
      ) : null}
      <Button pending={invite.isPending} onPress={submit}>
        {count > 1 ? `Enviar ${count} convites` : "Enviar convite"}
      </Button>
    </SheetFrame>
  )
}

const styles = StyleSheet.create({
  emails: {
    minHeight: 96,
    paddingTop: 13,
    paddingBottom: 13,
    textAlignVertical: "top",
  },
  actions: { gap: 10 },
})
