import { router } from "expo-router"
import { useState } from "react"
import {
  ActionSheetIOS,
  Alert,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"

import { ListRow, ListSection } from "@/components/grouped-list"
import { Txt } from "@/components/txt"
import { signOut } from "@/features/auth/finish"
import {
  Initials,
  InlineError,
  screenStyles,
} from "@/features/space-settings/parts"
import {
  useAcceptInvitation,
  useActiveSpaceId,
  useCurrentSpace,
  useMyInvitations,
  useMySpaces,
  useRejectInvitation,
  useSetActiveSpace,
} from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"
import { authClient } from "@/lib/auth"

/**
 * The space tab's root, like iOS Settings: the space I am in, where to manage
 * it, the other spaces I can switch to, and my account.
 */
export default function SpaceHome() {
  const activeId = useActiveSpaceId()
  const current = useCurrentSpace()
  const spaces = useMySpaces()
  const invitations = useMyInvitations()
  const switcher = useSetActiveSpace()
  const accept = useAcceptInvitation()
  const reject = useRejectInvitation()
  const { data: session } = authClient.useSession()
  const [signingOut, setSigningOut] = useState(false)

  const space = current.data?.space
  const me = current.data?.me
  const pendingInvites = invitations.data ?? []
  const mySpaces = spaces.data ?? []
  const fallbackName = mySpaces.find((item) => item.id === activeId)?.name

  function confirmSignOut() {
    Alert.alert(
      "Sair da conta?",
      "Você precisará entrar de novo neste iPhone.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Sair",
          style: "destructive",
          onPress: () => {
            setSigningOut(true)
            void signOut().finally(() => setSigningOut(false))
          },
        },
      ]
    )
  }

  function answerInvite(invite: (typeof pendingInvites)[number]) {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: invite.space.name,
        message: `Convite de ${invite.inviterName}`,
        options: ["Entrar no espaço", "Recusar convite", "Cancelar"],
        destructiveButtonIndex: 1,
        cancelButtonIndex: 2,
      },
      (index) => {
        if (index === 0) {
          accept.mutate({ invitationId: invite.id, spaceId: invite.space.id })
        } else if (index === 1) {
          reject.mutate({ invitationId: invite.id })
        }
      }
    )
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={screenStyles.content}
    >
      <View style={styles.hero}>
        <Initials
          name={space?.name ?? fallbackName ?? "?"}
          size={60}
          shape="square"
        />
        <View style={styles.heroText}>
          <Txt variant="title" numberOfLines={2}>
            {space?.name ?? fallbackName ?? " "}
          </Txt>
          <Txt variant="subhead" tone="muted">
            {me ? (me.isOwner ? (space?.ownerLabel ?? "Dono") : "Membro") : " "}
          </Txt>
        </View>
      </View>

      <ListSection>
        <ListRow
          icon="person.2"
          title="Membros"
          chevron
          onPress={() => router.push("/space/members")}
        />
        <ListRow
          icon="calendar"
          title="Calendários"
          chevron
          onPress={() => router.push("/space/calendars")}
        />
        <ListRow
          icon="gearshape"
          title="Ajustes do espaço"
          chevron
          onPress={() => router.push("/space/settings")}
        />
      </ListSection>

      <ListSection
        title="Seus espaços"
        footer={
          switcher.error ? (
            <InlineError
              message={errorMessage(
                switcher.error,
                "Não foi possível trocar de espaço. Tente novamente."
              )}
            />
          ) : undefined
        }
      >
        {mySpaces.map((item) => (
          <ListRow
            key={item.id}
            leading={<Initials name={item.name} size={30} shape="square" />}
            title={item.name}
            checked={item.id === activeId}
            pending={
              switcher.isPending && switcher.variables.spaceId === item.id
            }
            disabled={switcher.isPending}
            accessibilityHint={
              item.id === activeId ? undefined : "Abre este espaço"
            }
            onPress={() => {
              if (item.id !== activeId) switcher.mutate({ spaceId: item.id })
            }}
          />
        ))}
        <ListRow
          icon="plus"
          title="Novo espaço"
          onPress={() => router.push("/space/new-space")}
        />
      </ListSection>

      {pendingInvites.length > 0 ? (
        <ListSection
          title="Convites para você"
          footer={
            accept.error || reject.error ? (
              <InlineError
                message={errorMessage(
                  accept.error ?? reject.error,
                  "Não foi possível responder ao convite. Tente novamente."
                )}
              />
            ) : undefined
          }
        >
          {pendingInvites.map((invite) => (
            <ListRow
              key={invite.id}
              leading={
                <Initials name={invite.space.name} size={30} shape="square" />
              }
              title={invite.space.name}
              subtitle={`Convite de ${invite.inviterName}`}
              pending={
                (accept.isPending &&
                  accept.variables.invitationId === invite.id) ||
                (reject.isPending &&
                  reject.variables.invitationId === invite.id)
              }
              chevron
              onPress={() => answerInvite(invite)}
            />
          ))}
        </ListSection>
      ) : null}

      <ListSection title="Conta">
        <ListRow
          leading={<Initials name={session?.user.name ?? "?"} size={36} />}
          title={session?.user.name ?? "Minha conta"}
          subtitle={session?.user.email}
          subtitleLines={1}
          chevron
          onPress={() => router.push("/space/account")}
        />
      </ListSection>

      <ListSection>
        <ListRow
          title="Sair da conta"
          tone="destructive"
          centered
          pending={signingOut}
          onPress={confirmSignOut}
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
