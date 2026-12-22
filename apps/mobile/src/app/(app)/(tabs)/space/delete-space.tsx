import { router } from "expo-router"
import { useState } from "react"
import { Alert } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import { CodeConfirm } from "@/features/account/code-confirm"
import { useDeleteSpace } from "@/features/space-settings/api"
import { LoadState, screenStyles } from "@/features/space-settings/parts"
import { useCurrentSpace } from "@/features/spaces/api"

/** Deletes the active space (owner only): type its name, then the e-mailed code. */
export default function DeleteSpace() {
  const current = useCurrentSpace()
  const remove = useDeleteSpace()
  // Frozen once known: after the deletion the active space is another one.
  const [space, setSpace] = useState<{ name: string } | null>(null)
  const live = current.data
  if (!space && live?.me.isOwner) setSpace({ name: live.space.name })

  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={screenStyles.content}
    >
      {!space ? (
        <LoadState
          error={current.isError || current.data !== undefined}
          message={
            current.data
              ? "Só quem é dono do espaço pode excluí-lo."
              : "Não foi possível carregar o espaço"
          }
          onRetry={() => void current.refetch()}
        />
      ) : (
        <CodeConfirm
          action="delete-space"
          title={`Excluir o espaço ${space.name}?`}
          description="Todos os membros perdem o acesso, e os calendários, os eventos e os convites do espaço são removidos para sempre."
          confirmLabel="Excluir espaço"
          confirmName={{
            expected: space.name,
            label: `Digite "${space.name}" para confirmar`,
          }}
          onConfirm={({ code, confirmName }) =>
            remove.mutateAsync({ code, confirmName })
          }
          onDone={() => {
            router.dismissAll()
            Alert.alert("Espaço excluído.")
          }}
        />
      )}
    </KeyboardAwareScrollView>
  )
}
