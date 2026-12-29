import { router, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Alert, StyleSheet, View } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import { Button } from "@/components/button"
import { ListRow, ListSection } from "@/components/grouped-list"
import { Txt } from "@/components/txt"
import { CodeConfirm } from "@/features/account/code-confirm"
import {
  useSpaceMembers,
  useTransferOwnership,
} from "@/features/space-settings/api"
import {
  Initials,
  LoadState,
  screenStyles,
} from "@/features/space-settings/parts"
import { useCurrentSpace } from "@/features/spaces/api"

type After = "full" | "leave"

/**
 * Hands the space to another member (owner only): who takes it, what happens
 * to me (stay with full access or leave), then the e-mailed code.
 */
export default function Transfer() {
  const params = useLocalSearchParams<{ memberId?: string }>()
  const current = useCurrentSpace()
  const members = useSpaceMembers()
  const transfer = useTransferOwnership()
  const [memberId, setMemberId] = useState<string | null>(
    params.memberId ?? null
  )
  const [after, setAfter] = useState<After | null>(null)
  // Frozen on "Continuar": once the transfer lands, the lists change under us.
  const [confirming, setConfirming] = useState<{
    member: { id: string; name: string }
    after: After
    spaceName: string
    owner: string
  } | null>(null)

  const space = current.data?.space
  const candidates = (members.data?.members ?? []).filter(
    (member) => !member.isOwner && !member.isMe
  )
  const chosen = candidates.find((member) => member.id === memberId)
  const owner = (space?.ownerLabel ?? "Dono").toLocaleLowerCase("pt-BR")

  let body
  if (confirming) {
    const { member, spaceName, owner: title, after: then } = confirming
    body = (
      <CodeConfirm
        action="transfer-ownership"
        title={`Transferir ${spaceName} para ${member.name}?`}
        description={
          then === "leave"
            ? `Você sai do espaço assim que a transferência for concluída e perde o acesso a ele. Só quem assumir como ${title} pode desfazer isso.`
            : `Você continua no espaço com acesso total, mas deixa de ser ${title}. Só quem assumir como ${title} pode desfazer isso.`
        }
        confirmLabel="Transferir espaço"
        onConfirm={({ code }) =>
          transfer.mutateAsync({
            memberId: member.id,
            after: { type: then },
            code,
          })
        }
        onDone={() => {
          router.dismissAll()
          Alert.alert(
            "Espaço transferido",
            then === "leave"
              ? `${member.name} agora é ${title} do espaço. Você saiu do espaço.`
              : `${member.name} agora é ${title} do espaço.`
          )
        }}
      />
    )
  } else if (!space || !members.data) {
    body = (
      <LoadState
        error={current.isError || members.isError}
        message="Não foi possível carregar os membros"
        onRetry={() => {
          void current.refetch()
          void members.refetch()
        }}
      />
    )
  } else if (!current.data?.me.isOwner) {
    body = (
      <Txt tone="muted" style={styles.center}>
        Só quem é {owner} do espaço pode transferi-lo.
      </Txt>
    )
  } else if (candidates.length === 0) {
    body = (
      <Txt tone="muted" style={styles.center}>
        Convide alguém para o espaço antes de transferi-lo.
      </Txt>
    )
  } else {
    body = (
      <>
        <ListSection title="Quem assume o espaço?">
          {candidates.map((member) => (
            <ListRow
              key={member.id}
              leading={<Initials name={member.name} />}
              title={member.name}
              subtitle={member.email}
              subtitleLines={1}
              checked={member.id === memberId}
              onPress={() => setMemberId(member.id)}
            />
          ))}
        </ListSection>
        <ListSection title="E você?">
          <ListRow
            title="Continuar com acesso total"
            subtitle={`Você fica no espaço com todas as permissões. ${chosen?.name ?? "Quem assumir"} pode ajustar depois.`}
            checked={after === "full"}
            onPress={() => setAfter("full")}
          />
          <ListRow
            title="Sair do espaço"
            subtitle="Seus calendários pessoais (Só eu) serão excluídos."
            checked={after === "leave"}
            onPress={() => setAfter("leave")}
          />
        </ListSection>
        <View>
          <Button
            disabled={!chosen || !after}
            onPress={() => {
              if (chosen && after) {
                setConfirming({
                  member: { id: chosen.id, name: chosen.name },
                  after,
                  spaceName: space.name,
                  owner,
                })
              }
            }}
          >
            Continuar
          </Button>
        </View>
      </>
    )
  }

  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={screenStyles.content}
    >
      {body}
    </KeyboardAwareScrollView>
  )
}

const styles = StyleSheet.create({
  center: { textAlign: "center", paddingTop: 48 },
})
