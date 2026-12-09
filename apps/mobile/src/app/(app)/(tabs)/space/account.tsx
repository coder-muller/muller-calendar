import { router } from "expo-router"
import {
  ActionSheetIOS,
  Alert,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"

import { ListRow, ListSection } from "@/components/grouped-list"
import { Txt } from "@/components/txt"
import {
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
} from "@/features/account/api"
import { describeDevice, formatDateTime } from "@/features/account/device"
import {
  Initials,
  InlineError,
  screenStyles,
} from "@/features/space-settings/parts"
import { errorMessage } from "@/lib/api"
import { authClient } from "@/lib/auth"

/**
 * Who I am (name, e-mail), my password, where I am signed in, and deleting
 * the account. The e-mail is read-only here; the web changes it.
 */
export default function Account() {
  const { data: session } = authClient.useSession()
  const sessions = useSessions()
  const revoke = useRevokeSession()
  const revokeOthers = useRevokeOtherSessions()

  const user = session?.user
  const list = sessions.data ?? []
  const others = list.filter((item) => !item.isCurrent)

  function endSession(item: (typeof list)[number]) {
    const device = describeDevice(item.userAgent)
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: device.label,
        message:
          "Este dispositivo será desconectado e precisará entrar de novo.",
        options: ["Encerrar sessão", "Cancelar"],
        destructiveButtonIndex: 0,
        cancelButtonIndex: 1,
      },
      (index) => {
        if (index !== 0) return
        revoke.mutate(
          { token: item.token },
          {
            onError: (error) =>
              Alert.alert(
                "Sessão não encerrada",
                errorMessage(
                  error,
                  "Não foi possível encerrar a sessão. Tente novamente."
                )
              ),
          }
        )
      }
    )
  }

  function endOthers() {
    Alert.alert(
      "Encerrar outras sessões?",
      `${
        others.length === 1
          ? "O outro dispositivo será desconectado e precisará entrar de novo."
          : `Os outros ${others.length} dispositivos serão desconectados e precisarão entrar de novo.`
      } Este aqui continua conectado.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Encerrar sessões",
          style: "destructive",
          onPress: () =>
            revokeOthers.mutate(undefined, {
              onError: (error) =>
                Alert.alert(
                  "Sessões não encerradas",
                  errorMessage(
                    error,
                    "Não foi possível encerrar as sessões. Tente novamente."
                  )
                ),
            }),
        },
      ]
    )
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={screenStyles.content}
    >
      <View style={styles.hero}>
        <Initials name={user?.name ?? "?"} size={60} />
        <View style={styles.heroText}>
          <Txt variant="title" numberOfLines={2}>
            {user?.name ?? " "}
          </Txt>
          <Txt variant="subhead" tone="muted" selectable>
            {user?.email ?? " "}
          </Txt>
        </View>
      </View>

      <ListSection
        title="Perfil"
        footer="Como você aparece para as pessoas dos seus espaços."
      >
        <ListRow
          title="Nome"
          value={user?.name}
          chevron
          onPress={() =>
            router.push({
              pathname: "/space/rename",
              params: { field: "name" },
            })
          }
        />
        <ListRow title="E-mail" value={user?.email} />
      </ListSection>

      <ListSection
        title="Segurança"
        footer="Pelo menos 8 caracteres, com uma letra maiúscula e um número."
      >
        <ListRow
          icon="key"
          title="Alterar senha"
          chevron
          onPress={() => router.push("/space/change-password")}
        />
      </ListSection>

      <ListSection
        title="Sessões"
        footer={
          sessions.isError ? (
            <InlineError message="Não foi possível carregar as sessões." />
          ) : (
            "Onde sua conta está conectada. Toque em uma sessão para encerrá-la."
          )
        }
      >
        {sessions.isPending ? <ListRow title="Carregando…" pending /> : null}
        {list.map((item) => {
          const device = describeDevice(item.userAgent)
          return (
            <ListRow
              key={item.id}
              icon={device.kind === "mobile" ? "iphone" : "laptopcomputer"}
              title={device.label}
              subtitle={
                item.isCurrent
                  ? "Este dispositivo"
                  : `Última atividade ${formatDateTime(item.updatedAt)}`
              }
              pending={
                revoke.isPending && revoke.variables.token === item.token
              }
              accessibilityHint={
                item.isCurrent ? undefined : "Encerra esta sessão"
              }
              onPress={item.isCurrent ? undefined : () => endSession(item)}
            />
          )
        })}
        {others.length > 0 ? (
          <ListRow
            title="Encerrar outras sessões"
            tone="destructive"
            pending={revokeOthers.isPending}
            onPress={endOthers}
          />
        ) : null}
      </ListSection>

      <ListSection footer="Apaga seu perfil e seu acesso a todos os espaços. Para os espaços que são seus, você escolhe transferir ou excluir.">
        <ListRow
          icon="trash"
          title="Excluir conta"
          tone="destructive"
          chevron
          onPress={() => router.push("/space/delete-account")}
        />
      </ListSection>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 4,
  },
  heroText: { flex: 1, gap: 2 },
})
