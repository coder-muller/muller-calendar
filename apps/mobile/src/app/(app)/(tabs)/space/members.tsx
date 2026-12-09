import { router, Stack } from "expo-router"
import { useState } from "react"
import { ActionSheetIOS, Alert, RefreshControl, ScrollView } from "react-native"

import { ListRow, ListSection } from "@/components/grouped-list"
import {
  can,
  presetLabelOf,
  PRESET_LABEL,
} from "@/features/space-settings/access"
import {
  useCancelInvitation,
  useResendInvitation,
  useSpaceMembers,
  type SpaceInvitation,
} from "@/features/space-settings/api"
import { formatExpiry } from "@/features/space-settings/format"
import {
  Initials,
  InlineError,
  LoadState,
  screenStyles,
} from "@/features/space-settings/parts"
import { useCurrentSpace } from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"
import { useTheme } from "@/theme/use-theme"

/**
 * Who is in the space and the invitations still waiting. A row opens what
 * that person may do; inviting sits in the header for whoever may invite.
 */
export default function Members() {
  const { colors } = useTheme()
  const current = useCurrentSpace()
  const members = useSpaceMembers()
  const resend = useResendInvitation()
  const cancel = useCancelInvitation()
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const me = current.data?.me
  const data = members.data
  const canInvite = can(me, "invitation", "create")
  const canCancel = can(me, "invitation", "cancel")
  const ownerLabel = data?.ownerLabel ?? current.data?.space.ownerLabel ?? ""

  async function refresh() {
    setRefreshing(true)
    try {
      await Promise.all([members.refetch(), current.refetch()])
    } finally {
      setRefreshing(false)
    }
  }

  function inviteActions(invitation: SpaceInvitation) {
    const actions: { label: string; run: () => void; destructive?: boolean }[] =
      []
    if (canInvite) {
      actions.push({
        label: "Reenviar convite",
        run: () => {
          setNotice(null)
          resend.mutate(
            { invitationId: invitation.id },
            {
              onSuccess: () =>
                setNotice(`Convite reenviado para ${invitation.email}.`),
              onError: (error) =>
                Alert.alert(
                  "Convite não reenviado",
                  errorMessage(
                    error,
                    "Não foi possível reenviar o convite. Tente novamente."
                  )
                ),
            }
          )
        },
      })
    }
    if (canCancel) {
      actions.push({
        label: "Cancelar convite",
        destructive: true,
        run: () => {
          setNotice(null)
          cancel.mutate(
            { invitationId: invitation.id },
            {
              onError: (error) =>
                Alert.alert(
                  "Convite não cancelado",
                  errorMessage(
                    error,
                    "Não foi possível cancelar o convite. Tente novamente."
                  )
                ),
            }
          )
        },
      })
    }
    if (actions.length === 0) return
    const options = [...actions.map((action) => action.label), "Voltar"]
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: invitation.email,
        options,
        cancelButtonIndex: options.length - 1,
        destructiveButtonIndex: actions.findIndex(
          (action) => action.destructive
        ),
      },
      (index) => actions[index]?.run()
    )
  }

  return (
    <>
      {canInvite ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="person.badge.plus"
            accessibilityLabel="Convidar pessoas"
            tintColor={colors.foreground}
            onPress={() => router.push("/space/invite")}
          />
        </Stack.Toolbar>
      ) : null}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={screenStyles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
          />
        }
      >
        {!data || !me ? (
          <LoadState
            error={members.isError || current.isError}
            message="Não foi possível carregar os membros"
            onRetry={() => void refresh()}
          />
        ) : (
          <>
            <ListSection
              title="Membros"
              aside={undefined}
              footer={`${data.members.length} ${data.members.length === 1 ? "pessoa" : "pessoas"} no espaço.`}
            >
              {data.members.map((member) => {
                const openable = member.isOwner || member.access !== null
                const trailing = member.isOwner
                  ? ownerLabel
                  : member.access
                    ? presetLabelOf(member.access)
                    : undefined
                return (
                  <ListRow
                    key={member.id}
                    leading={<Initials name={member.name} />}
                    title={member.isMe ? `${member.name} (você)` : member.name}
                    subtitle={member.email}
                    subtitleLines={1}
                    value={trailing}
                    chevron={openable}
                    onPress={
                      openable
                        ? () =>
                            router.push({
                              pathname: "/space/member/[id]",
                              params: { id: member.id },
                            })
                        : undefined
                    }
                  />
                )
              })}
            </ListSection>

            {data.invitations.length > 0 || canInvite ? (
              <ListSection
                title="Convites pendentes"
                footer={
                  notice ? (
                    notice
                  ) : data.invitations.length === 0 ? (
                    "Quem você convidar aparece aqui até aceitar o convite."
                  ) : resend.error ? (
                    <InlineError
                      message={errorMessage(
                        resend.error,
                        "Não foi possível reenviar o convite. Tente novamente."
                      )}
                    />
                  ) : undefined
                }
              >
                {data.invitations.map((invitation) => {
                  const busy =
                    (resend.isPending &&
                      resend.variables.invitationId === invitation.id) ||
                    (cancel.isPending &&
                      cancel.variables.invitationId === invitation.id)
                  const actionable = canInvite || canCancel
                  return (
                    <ListRow
                      key={invitation.id}
                      leading={<Initials name={invitation.email} />}
                      title={invitation.email}
                      subtitle={`${PRESET_LABEL[invitation.preset]} · ${formatExpiry(invitation.expiresAt)} · por ${invitation.inviterName}`}
                      pending={busy}
                      chevron={actionable}
                      accessibilityHint={
                        actionable
                          ? "Reenviar ou cancelar o convite"
                          : undefined
                      }
                      onPress={
                        actionable ? () => inviteActions(invitation) : undefined
                      }
                    />
                  )
                })}
              </ListSection>
            ) : null}
          </>
        )}
      </ScrollView>
    </>
  )
}
