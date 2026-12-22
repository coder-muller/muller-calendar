import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { Button } from "@/components/button"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { AuthScreen } from "@/features/auth/auth-screen"
import { signOut } from "@/features/auth/finish"
import { errorMessage } from "@/lib/api"
import { radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

import {
  useAcceptInvitation,
  useCreateSpace,
  useMyInvitations,
  useMySpaces,
  useRejectInvitation,
  useSetActiveSpace,
} from "./api"

const NAME_MAX = 64

/**
 * No space yet: join one I was invited to, or create my own. Everything
 * else (holidays, colours, inviting people) can wait for the space screen.
 */
export function Onboarding() {
  const { colors } = useTheme()
  const [name, setName] = useState("")
  const [nameError, setNameError] = useState<string>()
  const create = useCreateSpace()
  const invitations = useMyInvitations()
  const accept = useAcceptInvitation()
  const reject = useRejectInvitation()
  const pendingInvites = invitations.data ?? []
  const spaces = useMySpaces()
  const open = useSetActiveSpace()
  const mySpaces = spaces.data ?? []

  function submit() {
    const trimmed = name.trim().replace(/\s+/g, " ")
    if (trimmed.length < 2) {
      setNameError("Dê um nome ao espaço")
      return
    }
    if (trimmed.length > NAME_MAX) {
      setNameError(`Use no máximo ${NAME_MAX} caracteres`)
      return
    }
    create.mutate({ name: trimmed })
  }

  return (
    <AuthScreen
      stepKey="onboarding"
      title="Seu espaço"
      subtitle="Um espaço reúne os calendários e as pessoas com quem você trabalha."
      footer={
        <Button variant="ghost" size="sm" onPress={() => void signOut()}>
          Sair da conta
        </Button>
      }
    >
      {mySpaces.length > 0 ? (
        <View style={styles.section}>
          <Txt variant="footnote" tone="muted">
            SEUS ESPAÇOS
          </Txt>
          {mySpaces.map((space) => (
            <View
              key={space.id}
              style={[
                styles.spaceRow,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Txt variant="headline" numberOfLines={1} style={styles.flex}>
                {space.name}
              </Txt>
              <Button
                size="sm"
                pending={open.isPending && open.variables.spaceId === space.id}
                onPress={() => open.mutate({ spaceId: space.id })}
              >
                Abrir
              </Button>
            </View>
          ))}
          {open.error ? (
            <Txt
              variant="footnote"
              tone="destructive"
              accessibilityRole="alert"
            >
              {errorMessage(
                open.error,
                "Não foi possível abrir o espaço. Tente novamente."
              )}
            </Txt>
          ) : null}
        </View>
      ) : null}

      {pendingInvites.length > 0 ? (
        <View style={styles.section}>
          <Txt variant="footnote" tone="muted">
            CONVITES PARA VOCÊ
          </Txt>
          {pendingInvites.map((invite) => (
            <View
              key={invite.id}
              style={[
                styles.invite,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Txt variant="headline" numberOfLines={2}>
                {invite.space.name}
              </Txt>
              <Txt variant="footnote" tone="muted" numberOfLines={1}>
                Convite de {invite.inviterName}
              </Txt>
              <View style={styles.inviteActions}>
                <Button
                  size="sm"
                  style={styles.flex}
                  pending={
                    accept.isPending &&
                    accept.variables.invitationId === invite.id
                  }
                  onPress={() =>
                    accept.mutate({
                      invitationId: invite.id,
                      spaceId: invite.space.id,
                    })
                  }
                >
                  Entrar no espaço
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  pending={
                    reject.isPending &&
                    reject.variables.invitationId === invite.id
                  }
                  onPress={() => reject.mutate({ invitationId: invite.id })}
                >
                  Recusar
                </Button>
              </View>
            </View>
          ))}
          {accept.error || reject.error ? (
            <Txt
              variant="footnote"
              tone="destructive"
              accessibilityRole="alert"
            >
              {errorMessage(
                accept.error ?? reject.error,
                "Não foi possível responder ao convite. Tente novamente."
              )}
            </Txt>
          ) : null}
        </View>
      ) : null}

      <View style={styles.section}>
        {pendingInvites.length > 0 || mySpaces.length > 0 ? (
          <Txt variant="footnote" tone="muted">
            OU CRIE UM NOVO
          </Txt>
        ) : null}
        <TextField
          label="Nome do espaço"
          value={name}
          onChangeText={(text) => {
            setName(text)
            setNameError(undefined)
            create.reset()
          }}
          placeholder="Escritório, Família, Clube…"
          autoCapitalize="sentences"
          returnKeyType="done"
          onSubmitEditing={submit}
          maxLength={NAME_MAX + 10}
          error={
            nameError ??
            (create.error
              ? errorMessage(
                  create.error,
                  "Não foi possível criar o espaço. Tente novamente."
                )
              : undefined)
          }
        />
        <Button pending={create.isPending} onPress={submit}>
          Criar espaço
        </Button>
      </View>
    </AuthScreen>
  )
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  flex: { flex: 1 },
  invite: {
    gap: 4,
    padding: 16,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
  },
  spaceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    paddingLeft: 16,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
  },
  inviteActions: { flexDirection: "row", gap: 8, marginTop: 10 },
})
